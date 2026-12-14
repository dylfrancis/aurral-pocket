package gateway

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The Cast relay passes songs and covers on to a Google Cast device that can't
// reach the server itself. It serves only the URLs the app registers, each
// under a random key, so another device on the network can reach nothing else
// through it and the server's token never leaves the phone.

type RelayConfig struct {
	// Peer is the Cast device's IP address. The relay listens on the phone's
	// address on the way to it.
	Peer string
	// Origin is the server as the app reaches it, scheme and host: its own, or
	// the loopback gateway's. Only its URLs are relayed.
	Origin string
	// HeadersJSON is a JSON object of headers every relayed request carries.
	HeadersJSON string
	// RootsPEM, as in Config, for an https Origin.
	RootsPEM string
	// Port is the port to try first.
	Port int
}

// RelayListener hears whether a Cast device is fetching through the relay,
// so the phone can stay awake for it and sleep otherwise.
type RelayListener interface {
	OnBusy(busy bool)
}

// relayIdleGrace is how long the relay stays busy after its last request ends.
// A Cast device fetches a song in a run of range requests with gaps between.
var relayIdleGrace = 30 * time.Second

// maxRelayURLs bounds a long session's registered URLs. The oldest go first.
const maxRelayURLs = 4096

var (
	relayMu      sync.Mutex
	currentRelay *relay

	relayListenerMu sync.Mutex
	relayListener   RelayListener
)

func SetRelayListener(l RelayListener) {
	relayListenerMu.Lock()
	relayListener = l
	relayListenerMu.Unlock()
}

// StartRelay opens the relay toward config.Peer and returns its base URL, the
// phone's address. Called again for the same server, headers and address, it
// keeps the relay running with the URLs it has; anything else replaces it.
func StartRelay(config *RelayConfig) (string, error) {
	if config == nil {
		return "", errors.New("gateway: a relay needs a config")
	}
	origin, err := parseOrigin(config.Origin)
	if err != nil {
		return "", err
	}
	peer, err := netip.ParseAddr(config.Peer)
	if err != nil {
		return "", fmt.Errorf("gateway: %q is not an IP address", config.Peer)
	}
	headers, err := parseHeaders(config.HeadersJSON)
	if err != nil {
		return "", err
	}
	local, err := localAddressToward(peer)
	if err != nil {
		return "", err
	}

	relayMu.Lock()
	defer relayMu.Unlock()
	wanted := relayKey{origin.String(), config.HeadersJSON, config.RootsPEM, local}
	if currentRelay != nil && currentRelay.key == wanted {
		return currentRelay.base, nil
	}
	if currentRelay != nil {
		currentRelay.close()
		currentRelay = nil
	}
	tlsConfig, err := clientTLS(config.RootsPEM, nil)
	if err != nil {
		return "", err
	}
	r, err := openRelay(wanted, origin, headers, tlsConfig, local, config.Port)
	if err != nil {
		return "", err
	}
	currentRelay = r
	logf("relay listening on %s for %s", r.ln.Addr(), origin.Redacted())
	return r.base, nil
}

// RelayURL registers upstream, a URL on the relay's server, and returns the
// address a Cast device fetches it from. The same URL gets the same address.
func RelayURL(upstream string) (string, error) {
	relayMu.Lock()
	r := currentRelay
	relayMu.Unlock()
	if r == nil {
		return "", errors.New("gateway: the relay isn't running")
	}
	return r.register(upstream)
}

// StopRelay closes the relay and forgets its URLs.
func StopRelay() {
	relayMu.Lock()
	r := currentRelay
	currentRelay = nil
	relayMu.Unlock()
	if r != nil {
		r.close()
		logf("relay stopped")
	}
}

type relayKey struct {
	origin      string
	headersJSON string
	rootsPEM    string
	local       netip.Addr
}

type relay struct {
	key       relayKey
	origin    *url.URL
	base      string
	ln        net.Listener
	srv       *http.Server
	transport *http.Transport

	mu       sync.Mutex
	byKey    map[string]*url.URL
	byURL    map[string]string
	order    []string
	active   int
	busy     bool
	idleGen  int
	closed   bool
	notifyMu sync.Mutex
	sentBusy bool
}

type upstreamContextKey struct{}

func openRelay(key relayKey, origin *url.URL, headers http.Header, tlsConfig *tls.Config, local netip.Addr, port int) (*relay, error) {
	ln, err := net.Listen("tcp", net.JoinHostPort(local.String(), strconv.Itoa(port)))
	if err != nil && port != 0 {
		logf("relay port %d is taken (%v); using another", port, err)
		ln, err = net.Listen("tcp", net.JoinHostPort(local.String(), "0"))
	}
	if err != nil {
		return nil, fmt.Errorf("gateway: opening the relay: %w", err)
	}
	host := net.JoinHostPort(strings.ReplaceAll(local.String(), "%", "%25"), strconv.Itoa(ln.Addr().(*net.TCPAddr).Port))
	r := &relay{
		key:    key,
		origin: origin,
		base:   "http://" + host,
		ln:     ln,
		byKey:  map[string]*url.URL{},
		byURL:  map[string]string{},
	}
	r.transport = &http.Transport{
		DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
			ctx, cancel := context.WithTimeout(ctx, dialTimeout)
			defer cancel()
			return directDial(ctx, network, address)
		},
		TLSClientConfig:     tlsConfig,
		ForceAttemptHTTP2:   true,
		MaxIdleConns:        16,
		MaxIdleConnsPerHost: 16,
		IdleConnTimeout:     60 * time.Second,
		TLSHandshakeTimeout: 15 * time.Second,
	}
	reverse := &httputil.ReverseProxy{
		Rewrite: func(pr *httputil.ProxyRequest) {
			target := pr.In.Context().Value(upstreamContextKey{}).(*url.URL)
			pr.Out.URL = cloneURL(target)
			// The target's own host, not the relay's.
			pr.Out.Host = ""
			// The Cast device has none of the server's cookies or
			// credentials to send, and gets none passed on.
			pr.Out.Header.Del("Cookie")
			pr.Out.Header.Del("Authorization")
			for name, values := range headers {
				pr.Out.Header[name] = values
			}
		},
		ModifyResponse: func(res *http.Response) error {
			r.keepRedirectsOnRelay(res)
			res.Header.Del("Set-Cookie")
			return nil
		},
		// Audio must not sit in a buffer.
		FlushInterval: -1,
		Transport:     r.transport,
		ErrorHandler: func(w http.ResponseWriter, req *http.Request, err error) {
			if errors.Is(err, context.Canceled) && req.Context().Err() != nil {
				// The Cast device gave up on this request, as it does when it seeks.
				return
			}
			target := req.Context().Value(upstreamContextKey{}).(*url.URL)
			logf("relay %s %s: %v", req.Method, target.Path, err)
			w.WriteHeader(http.StatusBadGateway)
		},
	}
	r.srv = &http.Server{Handler: r.handler(reverse), ReadHeaderTimeout: 15 * time.Second}
	go func() {
		if err := r.srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logf("relay on %s stopped: %v", ln.Addr(), err)
		}
	}()
	return r, nil
}

func (r *relay) handler(reverse http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.Method != http.MethodGet && req.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		target, ok := r.lookup(strings.TrimPrefix(req.URL.Path, "/"))
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		r.begin()
		defer r.end()
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		ctx := context.WithValue(req.Context(), upstreamContextKey{}, target)
		reverse.ServeHTTP(rec, req.WithContext(ctx))
		// The path only: the query carries the session token.
		logf("relay %s %s %d %dB %s", req.Method, target.Path, rec.status, rec.bytes,
			time.Since(start).Round(time.Millisecond))
	})
}

func (r *relay) register(upstream string) (string, error) {
	target, err := url.Parse(upstream)
	if err != nil || !sameOrigin(target, r.origin) {
		return "", fmt.Errorf("gateway: the relay only passes on %s", r.origin.Redacted())
	}
	// The fragment never reaches the server.
	target.Fragment, target.RawFragment = "", ""
	full := target.String()

	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return "", errors.New("gateway: the relay isn't running")
	}
	if key, ok := r.byURL[full]; ok {
		return r.base + "/" + key, nil
	}
	key, err := randomKey()
	if err != nil {
		return "", err
	}
	r.byKey[key] = target
	r.byURL[full] = key
	r.order = append(r.order, key)
	if len(r.order) > maxRelayURLs {
		oldest := r.order[0]
		r.order = r.order[1:]
		delete(r.byURL, r.byKey[oldest].String())
		delete(r.byKey, oldest)
	}
	return r.base + "/" + key, nil
}

func (r *relay) lookup(key string) (*url.URL, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	target, ok := r.byKey[key]
	return target, ok
}

// keepRedirectsOnRelay sends a redirect to another of the server's URLs back
// through the relay, since the Cast device can't follow it there. The loopback
// gateway has already made those relative.
func (r *relay) keepRedirectsOnRelay(res *http.Response) {
	location := res.Header.Get("Location")
	if location == "" || res.Request == nil {
		return
	}
	target, err := res.Request.URL.Parse(location)
	if err != nil || !sameOrigin(target, r.origin) {
		return
	}
	relayed, err := r.register(target.String())
	if err != nil {
		return
	}
	res.Header.Set("Location", relayed)
}

func (r *relay) begin() {
	r.mu.Lock()
	r.active++
	r.idleGen++
	r.busy = true
	r.mu.Unlock()
	r.notifyBusy()
}

func (r *relay) end() {
	r.mu.Lock()
	r.active--
	if r.active > 0 {
		r.mu.Unlock()
		return
	}
	r.idleGen++
	gen := r.idleGen
	r.mu.Unlock()
	time.AfterFunc(relayIdleGrace, func() {
		r.mu.Lock()
		if r.idleGen != gen {
			r.mu.Unlock()
			return
		}
		r.busy = false
		r.mu.Unlock()
		r.notifyBusy()
	})
}

// notifyBusy tells the listener the current state, once per change. Sends are
// serialized and read the state as they go, so the last one is always right.
func (r *relay) notifyBusy() {
	r.notifyMu.Lock()
	defer r.notifyMu.Unlock()
	r.mu.Lock()
	busy := r.busy && !r.closed
	changed := busy != r.sentBusy
	r.sentBusy = busy
	r.mu.Unlock()
	if !changed {
		return
	}
	relayListenerMu.Lock()
	l := relayListener
	relayListenerMu.Unlock()
	if l != nil {
		l.OnBusy(busy)
	}
}

func (r *relay) close() {
	r.mu.Lock()
	r.closed = true
	r.byKey, r.byURL, r.order = map[string]*url.URL{}, map[string]string{}, nil
	r.mu.Unlock()
	r.srv.Close()
	r.transport.CloseIdleConnections()
	r.notifyBusy()
}

// localAddressToward is the phone's address on the way to peer. Dialing UDP
// sends nothing: it only asks the system for the route.
func localAddressToward(peer netip.Addr) (netip.Addr, error) {
	conn, err := net.Dial("udp", netip.AddrPortFrom(peer, 8009).String())
	if err != nil {
		return netip.Addr{}, fmt.Errorf("gateway: no route to the Cast device: %w", err)
	}
	defer conn.Close()
	local := conn.LocalAddr().(*net.UDPAddr).AddrPort().Addr().Unmap()
	if !local.IsValid() || local.IsUnspecified() {
		return netip.Addr{}, errors.New("gateway: no address toward the Cast device")
	}
	return local, nil
}

func parseOrigin(raw string) (*url.URL, error) {
	origin, err := url.Parse(raw)
	if err != nil || (origin.Scheme != "http" && origin.Scheme != "https") || origin.Host == "" {
		return nil, fmt.Errorf("gateway: %q is not an http or https URL", raw)
	}
	return &url.URL{Scheme: strings.ToLower(origin.Scheme), Host: strings.ToLower(origin.Host)}, nil
}

func parseHeaders(raw string) (http.Header, error) {
	headers := http.Header{}
	if raw == "" {
		return headers, nil
	}
	var values map[string]string
	if err := json.Unmarshal([]byte(raw), &values); err != nil {
		return nil, fmt.Errorf("gateway: HeadersJSON: %w", err)
	}
	for name, value := range values {
		headers.Set(name, value)
	}
	return headers, nil
}

func sameOrigin(target, origin *url.URL) bool {
	return strings.EqualFold(target.Scheme, origin.Scheme) && strings.EqualFold(target.Host, origin.Host)
}

func cloneURL(u *url.URL) *url.URL {
	c := *u
	if u.User != nil {
		user := *u.User
		c.User = &user
	}
	return &c
}

// randomKey is 128 random bits, unguessable to another device on the network.
func randomKey() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}
