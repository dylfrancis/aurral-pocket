// Package gateway joins a tailnet with tsnet and serves a loopback HTTP proxy
// to one Aurral server on it. gomobile binds every exported name, so only the
// mobile API is exported.
package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"time"

	"tailscale.com/client/local"
	"tailscale.com/envknob"
	"tailscale.com/ipn"
	"tailscale.com/tsnet"
)

type Config struct {
	// StateDir holds the node's keys. Keep it out of backups: a key restored on
	// a second phone would fight the first for the same node.
	StateDir string
	Hostname string
	// ControlURL is empty for Tailscale, or a Headscale server's URL.
	ControlURL string
	// AuthKey is only read the first time. Leave it empty to sign in in the
	// browser instead.
	AuthKey string
	// Upstream is the server's tailnet URL.
	Upstream string
	// Port is the loopback port to try first. URLs the app already handed the
	// player stay valid while it doesn't change.
	Port int
	// Verbose adds tsnet's backend logs, which are long.
	Verbose bool
}

type StatusListener interface {
	OnStatus(statusJSON string)
}

type status struct {
	// State is "Off" or a tailscale backend state: NoState, NeedsLogin,
	// NeedsMachineAuth, Starting, Running or Stopped.
	State      string   `json:"state"`
	LoginURL   string   `json:"loginURL,omitempty"`
	Port       int      `json:"port,omitempty"`
	TailnetIPs []string `json:"tailnetIPs,omitempty"`
	DNSName    string   `json:"dnsName,omitempty"`
	Error      string   `json:"error,omitempty"`
}

var (
	mu       sync.Mutex
	current  *gateway
	upstream string

	listenerMu sync.Mutex
	listener   StatusListener
)

var logger = log.New(os.Stderr, "[gateway] ", log.LstdFlags|log.Lmicroseconds)

func logf(format string, args ...any) { logger.Printf(format, args...) }

// startingWait is how long a request waits for a node that hasn't heard from
// Tailscale yet, where tsnet would fail it at once. Short, so a launch with no
// connection still turns to offline quickly.
var startingWait = 10 * time.Second

type gateway struct {
	ts       *tsnet.Server
	loopback *loopbackServer
	proxy    *proxy
	cancel   context.CancelFunc
	stateDir string

	mu       sync.Mutex
	status   status
	lastSent string
	// changed closes when the state changes.
	changed chan struct{}
	// onTailnet is cancelled, with errNeedsLogin, when the node needs signing
	// in again, which ends the requests that were on their way.
	onTailnet context.Context
	cutOff    context.CancelCauseFunc
	// joined is set once the node has been running.
	joined bool

	// tsnet's control client sends the auth key it started with on every
	// login, and a one-off key is refused once used, so a node that needs
	// signing in again would never get a sign-in page. Once the key has done
	// its job, dropKey starts the control client again without it.
	keyMu   sync.Mutex
	withKey bool
	dropKey func(context.Context) error
}

func newGateway(ts *tsnet.Server, cancel context.CancelFunc, stateDir string) *gateway {
	g := &gateway{
		ts:       ts,
		cancel:   cancel,
		stateDir: stateDir,
		status:   status{State: ipn.NoState.String()},
		changed:  make(chan struct{}),
	}
	g.onTailnet, g.cutOff = context.WithCancelCause(context.Background())
	return g
}

func SetStatusListener(l StatusListener) {
	listenerMu.Lock()
	listener = l
	listenerMu.Unlock()
}

// Start joins the tailnet and opens the loopback proxy, returning its port.
// It returns as soon as the port is open: requests wait there until the node
// is connected. Calling it again for the same upstream returns the same port.
func Start(config *Config) (int, error) {
	mu.Lock()
	defer mu.Unlock()
	if config == nil || config.Upstream == "" || config.StateDir == "" {
		return 0, errors.New("gateway: Upstream and StateDir are required")
	}
	if current != nil {
		if config.Upstream != upstream {
			return 0, fmt.Errorf("gateway: already running for another server")
		}
		return current.loopback.currentPort(), nil
	}
	target, err := url.Parse(config.Upstream)
	if err != nil || (target.Scheme != "http" && target.Scheme != "https") || target.Host == "" {
		return 0, fmt.Errorf("gateway: %q is not an http or https URL", config.Upstream)
	}

	// Nothing about the phone goes to log.tailscale.com.
	envknob.SetNoLogsNoSupport()
	ts := &tsnet.Server{
		Dir:        config.StateDir,
		Hostname:   config.Hostname,
		ControlURL: config.ControlURL,
		AuthKey:    config.AuthKey,
		UserLogf:   logf,
	}
	if config.Verbose {
		ts.Logf = logf
	}
	if err := ts.Start(); err != nil {
		return 0, fmt.Errorf("gateway: starting tailscale: %w", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	g := newGateway(ts, cancel, config.StateDir)
	g.withKey = config.AuthKey != ""
	g.dropKey = func(ctx context.Context) error {
		lc, err := ts.LocalClient()
		if err != nil {
			return err
		}
		// Empty options keep the saved prefs and leave the key out.
		return lc.Start(ctx, ipn.Options{})
	}
	g.proxy = newProxy(target, ts.Dial, logf)
	loopback, err := openLoopbackServer(config.Port, g.gate(g.proxy), logf)
	if err != nil {
		cancel()
		ts.Close()
		return 0, fmt.Errorf("gateway: opening the loopback port: %w", err)
	}
	g.loopback = loopback
	current, upstream = g, config.Upstream
	go g.watch(ctx)
	go g.watchdog(ctx)
	logf("listening on 127.0.0.1:%d for %s", loopback.currentPort(), target.Redacted())
	return loopback.currentPort(), nil
}

// Stop closes the proxy and leaves the tailnet until the next Start. The node
// stays registered.
func Stop() error {
	g := take()
	if g == nil {
		return nil
	}
	err := g.close()
	notify(status{State: "Off"})
	return err
}

// Forget logs this phone's node out of the tailnet, bringing it up briefly if
// the gateway isn't running, then deletes its keys in stateDir either way.
func Forget(stateDir, controlURL string) error {
	if stateDir == "" {
		return errors.New("gateway: StateDir is required")
	}
	g := take()
	var ts *tsnet.Server
	if g != nil {
		ts = g.ts
	} else if _, err := os.Stat(filepath.Join(stateDir, "tailscaled.state")); err == nil {
		envknob.SetNoLogsNoSupport()
		ts = &tsnet.Server{Dir: stateDir, ControlURL: controlURL, UserLogf: logf}
		if err := ts.Start(); err != nil {
			ts = nil
		}
	}

	var err error
	if ts != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		if lc, lcErr := ts.LocalClient(); lcErr == nil {
			err = lc.Logout(ctx)
		} else {
			err = lcErr
		}
	}
	if g != nil {
		err = errors.Join(err, g.close())
	} else if ts != nil {
		ts.Close()
	}
	err = errors.Join(err, os.RemoveAll(stateDir))
	notify(status{State: "Off"})
	return err
}

// Status is the current status as JSON.
func Status() string {
	mu.Lock()
	g := current
	mu.Unlock()
	if g == nil {
		return `{"state":"Off"}`
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	b, _ := json.Marshal(g.status)
	return string(b)
}

// SignIn asks Tailscale for a sign-in page, which arrives as the status's
// loginURL. tsnet only asks for one when it starts, so a node key that expires
// later leaves the node with none. It does nothing unless the node needs
// signing in: a new login replaces the node's key.
func SignIn() error {
	mu.Lock()
	g := current
	mu.Unlock()
	if g == nil {
		return errors.New("gateway: not running")
	}
	if state, _ := g.state(); state != ipn.NeedsLogin.String() {
		return nil
	}
	if err := g.forgetAuthKey(); err != nil {
		return err
	}
	lc, err := g.ts.LocalClient()
	if err != nil {
		return fmt.Errorf("gateway: %w", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return lc.StartLoginInteractive(ctx)
}

// CheckListener reopens the loopback port if iOS took it while the app was
// suspended. The app calls it on the way back to the foreground.
func CheckListener() {
	mu.Lock()
	g := current
	mu.Unlock()
	if g != nil {
		g.checkLoopback("foreground")
	}
}

func take() *gateway {
	mu.Lock()
	defer mu.Unlock()
	g := current
	current, upstream = nil, ""
	return g
}

func (g *gateway) close() error {
	g.cancel()
	g.loopback.close()
	return g.ts.Close()
}

// gate stands in front of the proxy. tsnet holds a dial while the node needs
// signing in, until it times out, so the gate refuses those requests at once.
// It holds requests while the node hasn't heard from Tailscale yet, which tsnet
// would fail at once.
func (g *gateway) gate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := g.awaitNode(r.Context()); err != nil {
			if errors.Is(err, errNeedsLogin) {
				refuse(w, "needs-login")
			}
			return
		}
		// A request already on its way when the node needs signing in rides a
		// connection that's now dead, and would hang until TCP gave up.
		ctx, cancel := context.WithCancelCause(r.Context())
		defer cancel(nil)
		g.mu.Lock()
		onTailnet := g.onTailnet
		g.mu.Unlock()
		stop := context.AfterFunc(onTailnet, func() { cancel(context.Cause(onTailnet)) })
		defer stop()
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// forgetAuthKey drops the auth key from tsnet's control client, once.
func (g *gateway) forgetAuthKey() error {
	g.keyMu.Lock()
	defer g.keyMu.Unlock()
	if !g.withKey {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := g.dropKey(ctx); err != nil {
		return fmt.Errorf("gateway: dropping the auth key: %w", err)
	}
	g.withKey = false
	logf("dropped the auth key the node joined with")
	// The key's refusal is no longer the reason the node can't sign in.
	g.update(func(s *status) { s.Error = "" })
	return nil
}

// awaitNode returns errNeedsLogin while the node needs signing in, and waits
// up to startingWait while it hasn't heard from Tailscale yet. Anything else
// is tsnet's to answer.
func (g *gateway) awaitNode(ctx context.Context) error {
	wait := time.NewTimer(startingWait)
	defer wait.Stop()
	for {
		state, changed := g.state()
		switch state {
		case ipn.NeedsLogin.String():
			return errNeedsLogin
		case ipn.NoState.String():
		default:
			return nil
		}
		select {
		case <-changed:
		case <-wait.C:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

func (g *gateway) state() (string, <-chan struct{}) {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.status.State, g.changed
}

func (g *gateway) watch(ctx context.Context) {
	lc, err := g.ts.LocalClient()
	if err != nil {
		g.update(func(s *status) { s.Error = err.Error() })
		return
	}
	for ctx.Err() == nil {
		w, err := lc.WatchIPNBus(ctx, ipn.NotifyInitialState)
		if err != nil {
			sleep(ctx, time.Second)
			continue
		}
		for {
			n, err := w.Next()
			if err != nil {
				break
			}
			if n.ErrMessage != nil {
				msg := *n.ErrMessage
				g.update(func(s *status) { s.Error = msg })
			}
			g.refresh(ctx, lc)
		}
		w.Close()
	}
}

func (g *gateway) refresh(ctx context.Context, lc *local.Client) {
	node, err := lc.StatusWithoutPeers(ctx)
	if err != nil {
		return
	}
	g.update(func(s *status) {
		s.State = node.BackendState
		s.LoginURL = ""
		if node.BackendState == ipn.NeedsLogin.String() {
			s.LoginURL = node.AuthURL
		}
		s.TailnetIPs = s.TailnetIPs[:0]
		for _, ip := range node.TailscaleIPs {
			s.TailnetIPs = append(s.TailnetIPs, ip.String())
		}
		if node.Self != nil {
			s.DNSName = node.Self.DNSName
		}
		if node.BackendState == ipn.Running.String() {
			s.Error = ""
		}
	})
}

// watchdog checks the loopback port every second. It also notes how long the
// process was suspended, which is when iOS takes listeners back.
func (g *gateway) watchdog(ctx context.Context) {
	t := time.NewTicker(time.Second)
	defer t.Stop()
	last := time.Now().Round(0)
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-t.C:
			now = now.Round(0)
			if gap := now.Sub(last); gap > 5*time.Second {
				logf("woke after %s", gap.Round(time.Second))
			}
			last = now
			g.checkLoopback("watchdog")
		}
	}
}

func (g *gateway) checkLoopback(caller string) {
	reopened, port, err := g.loopback.check()
	switch {
	case errors.Is(err, errClosed):
	case err != nil:
		logf("%s: can't reopen the loopback port: %v", caller, err)
		g.update(func(s *status) { s.Error = err.Error() })
	case reopened:
		logf("%s: reopened the loopback port on %d", caller, port)
		g.update(func(*status) {})
	}
}

// update changes the status and tells the listener when the JSON changed.
func (g *gateway) update(change func(*status)) {
	g.mu.Lock()
	was := g.status.State
	change(&g.status)
	if g.loopback != nil {
		g.status.Port = g.loopback.currentPort()
	}
	lost, rejoin := false, false
	if g.status.State != was {
		close(g.changed)
		g.changed = make(chan struct{})
		switch g.status.State {
		case ipn.Running.String():
			g.joined = true
		case ipn.NeedsLogin.String():
			g.cutOff(errNeedsLogin)
			g.onTailnet, g.cutOff = context.WithCancelCause(context.Background())
			lost = true
			// Before it has joined, NeedsLogin is the key still being read.
			rejoin = g.joined
		}
	}
	b, _ := json.Marshal(g.status)
	changed := string(b) != g.lastSent
	g.lastSent = string(b)
	g.mu.Unlock()
	if lost && g.proxy != nil {
		// Pooled connections died with the node's place on the tailnet.
		g.proxy.transport.CloseIdleConnections()
	}
	if rejoin {
		go func() {
			if err := g.forgetAuthKey(); err != nil {
				logf("%v", err)
			}
		}()
	}
	if changed {
		send(string(b))
	}
}

func notify(s status) {
	b, _ := json.Marshal(s)
	send(string(b))
}

func send(statusJSON string) {
	listenerMu.Lock()
	l := listener
	listenerMu.Unlock()
	if l != nil {
		l.OnStatus(statusJSON)
	}
}

func sleep(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}
