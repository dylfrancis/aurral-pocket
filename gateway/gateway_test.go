package gateway

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"
	"time"
)

// gatewayIn serves upstream through the gate with the node in state, without
// a tsnet server: the proxy dials with dial.
func gatewayIn(t *testing.T, state string, upstream *httptest.Server, dial dialFunc) (string, *gateway) {
	t.Helper()
	target, _ := url.Parse(upstream.URL)
	logs := &logBuffer{}
	g := newGateway(nil, func() {}, "")
	g.status.State = state
	g.proxy = newProxy(target, dial, nil, "unreachable", logs.logf)
	loopback, err := openLoopbackServer(0, g.gate(g.proxy), logs.logf)
	if err != nil {
		t.Fatal(err)
	}
	g.loopback = loopback
	t.Cleanup(loopback.close)
	return fmt.Sprintf("http://127.0.0.1:%d", loopback.currentPort()), g
}

func setState(g *gateway, state string) {
	g.update(func(s *status) { s.State = state })
}

func ok(w http.ResponseWriter, _ *http.Request) { io.WriteString(w, "ok") }

func get(t *testing.T, url string) (*http.Response, error) {
	t.Helper()
	res, err := http.Get(url)
	if err == nil {
		io.Copy(io.Discard, res.Body)
		res.Body.Close()
	}
	return res, err
}

func wantGateway(t *testing.T, res *http.Response, err error, reason string) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != http.StatusBadGateway || res.Header.Get(GatewayHeader) != reason {
		t.Fatalf("got %d with %s %q, want 502 %q", res.StatusCode, GatewayHeader, res.Header.Get(GatewayHeader), reason)
	}
}

func TestRefusesRequestsWhileTheNodeNeedsSignIn(t *testing.T) {
	var reached atomic.Bool
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reached.Store(true)
	}))
	t.Cleanup(upstream.Close)
	base, _ := gatewayIn(t, "NeedsLogin", upstream, directDial)

	res, err := get(t, base+"/api/health")
	wantGateway(t, res, err, "needs-login")
	if reached.Load() {
		t.Fatal("the request reached the server")
	}
}

func TestHoldsRequestsUntilTheNodeHearsFromTailscale(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(ok))
	t.Cleanup(upstream.Close)
	base, g := gatewayIn(t, "NoState", upstream, directDial)

	answered := make(chan int, 1)
	go func() {
		res, err := get(t, base+"/api/health")
		if err != nil {
			answered <- 0
			return
		}
		answered <- res.StatusCode
	}()
	select {
	case code := <-answered:
		t.Fatalf("answered %d before the node heard from Tailscale", code)
	case <-time.After(200 * time.Millisecond):
	}

	setState(g, "Running")
	select {
	case code := <-answered:
		if code != http.StatusOK {
			t.Fatalf("got %d", code)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("still held once the node was running")
	}
}

func TestStopsHoldingAfterTheStartingWait(t *testing.T) {
	was := startingWait
	startingWait = 50 * time.Millisecond
	t.Cleanup(func() { startingWait = was })
	upstream := httptest.NewServer(http.HandlerFunc(ok))
	t.Cleanup(upstream.Close)
	refuse := func(context.Context, string, string) (net.Conn, error) {
		return nil, errors.New("tsnet: backend in state NoState")
	}
	base, _ := gatewayIn(t, "NoState", upstream, refuse)

	start := time.Now()
	res, err := get(t, base+"/api/health")
	wantGateway(t, res, err, "unreachable")
	if waited := time.Since(start); waited < startingWait || waited > 5*time.Second {
		t.Fatalf("answered after %s", waited)
	}
}

func TestEndsRequestsInFlightWhenTheNodeNeedsSignIn(t *testing.T) {
	arrived := make(chan struct{})
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Stands in for a connection that died with the node's place on the
		// tailnet: no answer ever comes.
		close(arrived)
		<-r.Context().Done()
	}))
	t.Cleanup(upstream.Close)
	base, g := gatewayIn(t, "Running", upstream, directDial)

	type result struct {
		res *http.Response
		err error
	}
	answered := make(chan result, 1)
	go func() {
		res, err := get(t, base+"/api/health")
		answered <- result{res, err}
	}()
	<-arrived

	setState(g, "NeedsLogin")
	select {
	case r := <-answered:
		wantGateway(t, r.res, r.err, "needs-login")
	case <-time.After(5 * time.Second):
		t.Fatal("the request still hung once the node needed signing in")
	}
}

func TestDropsPooledConnectionsWhenTheNodeNeedsSignIn(t *testing.T) {
	var opened atomic.Int32
	upstream := httptest.NewUnstartedServer(http.HandlerFunc(ok))
	upstream.Config.ConnState = func(_ net.Conn, state http.ConnState) {
		if state == http.StateNew {
			opened.Add(1)
		}
	}
	upstream.Start()
	t.Cleanup(upstream.Close)
	base, g := gatewayIn(t, "Running", upstream, directDial)

	if res, err := get(t, base+"/a"); err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("first request: %v %v", res, err)
	}
	setState(g, "NeedsLogin")
	setState(g, "Running")
	if res, err := get(t, base+"/b"); err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("second request: %v %v", res, err)
	}
	if n := opened.Load(); n != 2 {
		t.Fatalf("opened %d connections to the server, want 2: the pooled one was reused", n)
	}
}

func TestDropsTheAuthKeyOnceTheNodeNeedsSignInAfterJoining(t *testing.T) {
	g := newGateway(nil, func() {}, "")
	g.withKey = true
	dropped := make(chan struct{}, 4)
	g.dropKey = func(context.Context) error {
		dropped <- struct{}{}
		return nil
	}
	wantDrops := func(n int) {
		t.Helper()
		deadline := time.After(time.Second)
		for got := 0; ; {
			select {
			case <-dropped:
				got++
				if got > n {
					t.Fatalf("dropped the key %d times, want %d", got, n)
				}
			case <-deadline:
				if got != n {
					t.Fatalf("dropped the key %d times, want %d", got, n)
				}
				return
			}
		}
	}

	// Joining: NeedsLogin while the key is still being read.
	setState(g, "NeedsLogin")
	setState(g, "Starting")
	wantDrops(0)

	setState(g, "Running")
	setState(g, "NeedsLogin")
	wantDrops(1)

	setState(g, "Running")
	setState(g, "NeedsLogin")
	wantDrops(0)
}
