package gateway

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

type busyRecorder struct {
	mu    sync.Mutex
	calls []bool
}

func (b *busyRecorder) OnBusy(busy bool) {
	b.mu.Lock()
	b.calls = append(b.calls, busy)
	b.mu.Unlock()
}

func (b *busyRecorder) seen() []bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	return append([]bool(nil), b.calls...)
}

// startRelay relays server's URLs on loopback, which stands in for the phone's
// address toward a Cast device on the same host.
func startRelay(t *testing.T, server *httptest.Server, headersJSON string) string {
	t.Helper()
	base, err := StartRelay(&RelayConfig{Peer: "127.0.0.1", Origin: server.URL, HeadersJSON: headersJSON})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(StopRelay)
	return base
}

func relayURL(t *testing.T, upstream string) string {
	t.Helper()
	relayed, err := RelayURL(upstream)
	if err != nil {
		t.Fatal(err)
	}
	return relayed
}

func fetch(t *testing.T, target string, header http.Header) *http.Response {
	t.Helper()
	req, _ := http.NewRequest(http.MethodGet, target, nil)
	for name, values := range header {
		req.Header[name] = values
	}
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	}}
	res, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { res.Body.Close() })
	return res
}

func TestRelayPassesOnARegisteredURLWithItsTokenAndHeaders(t *testing.T) {
	var seen *http.Request
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.Clone(r.Context())
		w.Header().Set("Set-Cookie", "session=s")
		w.Header().Set("Content-Range", "bytes 2-4/10")
		w.WriteHeader(http.StatusPartialContent)
		io.WriteString(w, "abc")
	}))
	defer server.Close()
	startRelay(t, server, `{"CF-Access-Client-Id":"proxy-id"}`)

	relayed := relayURL(t, server.URL+"/api/library/stream/12/3?token=t#type=audio/flac")
	if strings.Contains(relayed, "token") || strings.Contains(relayed, "stream") {
		t.Fatalf("the relay URL gives away the server's: %s", relayed)
	}
	res := fetch(t, relayed, http.Header{"Range": {"bytes=2-4"}, "Cookie": {"c=1"}})
	body, _ := io.ReadAll(res.Body)

	if res.StatusCode != http.StatusPartialContent || string(body) != "abc" {
		t.Fatalf("got %d %q", res.StatusCode, body)
	}
	if seen.URL.Path != "/api/library/stream/12/3" || seen.URL.Query().Get("token") != "t" {
		t.Fatalf("server got %s", seen.URL)
	}
	if seen.Header.Get("Range") != "bytes=2-4" || seen.Header.Get("CF-Access-Client-Id") != "proxy-id" {
		t.Fatalf("server got headers %v", seen.Header)
	}
	if seen.Header.Get("Cookie") != "" || res.Header.Get("Set-Cookie") != "" {
		t.Fatal("cookies crossed the relay")
	}
}

func TestRelayServesOnlyWhatWasRegistered(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, "secret")
	}))
	defer server.Close()
	base := startRelay(t, server, "")
	relayed := relayURL(t, server.URL+"/api/library/stream/12/3?token=t")

	if res := fetch(t, base+"/api/library/stream/12/3?token=t", nil); res.StatusCode != http.StatusNotFound {
		t.Fatalf("the server's own path got %d", res.StatusCode)
	}
	if res := fetch(t, base+"/nothing", nil); res.StatusCode != http.StatusNotFound {
		t.Fatalf("an unknown key got %d", res.StatusCode)
	}
	res, err := http.Post(relayed, "text/plain", strings.NewReader("x"))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusMethodNotAllowed {
		t.Fatalf("a POST got %d", res.StatusCode)
	}
	if _, err := RelayURL("https://elsewhere.example/api/x"); err == nil {
		t.Fatal("registered another host's URL")
	}
}

func TestRelayGivesTheSameURLTheSameAddress(t *testing.T) {
	server := httptest.NewServer(http.NotFoundHandler())
	defer server.Close()
	startRelay(t, server, "")

	first := relayURL(t, server.URL+"/api/a?token=t#type=audio/mpeg")
	if again := relayURL(t, server.URL+"/api/a?token=t"); again != first {
		t.Fatalf("%s then %s", first, again)
	}
	if other := relayURL(t, server.URL+"/api/b?token=t"); other == first {
		t.Fatal("two URLs share an address")
	}
}

func TestRelayKeepsTheServersRedirectsOnTheRelay(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/flow/stream/1":
			// As the loopback gateway passes one on: relative.
			http.Redirect(w, r, "/api/clips/1?token=t", http.StatusFound)
		case "/api/flow/stream/2":
			http.Redirect(w, r, "https://cdn.example/clip.mp3", http.StatusFound)
		case "/api/clips/1":
			io.WriteString(w, "clip "+r.URL.Query().Get("token"))
		}
	}))
	defer server.Close()
	startRelay(t, server, "")

	here := fetch(t, relayURL(t, server.URL+"/api/flow/stream/1?token=t"), nil)
	clip := fetch(t, here.Header.Get("Location"), nil)
	body, _ := io.ReadAll(clip.Body)
	if string(body) != "clip t" {
		t.Fatalf("followed to %q, %q", here.Header.Get("Location"), body)
	}

	away := fetch(t, relayURL(t, server.URL+"/api/flow/stream/2?token=t"), nil)
	if away.Header.Get("Location") != "https://cdn.example/clip.mp3" {
		t.Fatalf("another host's redirect became %q", away.Header.Get("Location"))
	}
}

func TestRelayIsBusyWhileFetchedAndForAWhileAfter(t *testing.T) {
	was := relayIdleGrace
	relayIdleGrace = 50 * time.Millisecond
	t.Cleanup(func() { relayIdleGrace = was })
	busy := &busyRecorder{}
	SetRelayListener(busy)
	t.Cleanup(func() { SetRelayListener(nil) })

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, "a")
	}))
	defer server.Close()
	startRelay(t, server, "")
	relayed := relayURL(t, server.URL+"/api/a?token=t")

	fetch(t, relayed, nil)
	fetch(t, relayed, nil)
	if got := busy.seen(); len(got) != 1 || !got[0] {
		t.Fatalf("while fetching: %v", got)
	}
	deadline := time.Now().Add(2 * time.Second)
	for len(busy.seen()) < 2 && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}
	if got := busy.seen(); len(got) != 2 || got[1] {
		t.Fatalf("after: %v", got)
	}
}

func TestRelayStartsOverForAnotherServerAndStops(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, "a")
	}))
	defer server.Close()
	other := httptest.NewServer(http.NotFoundHandler())
	defer other.Close()
	base := startRelay(t, server, "")
	relayed := relayURL(t, server.URL+"/api/a?token=t")

	again, err := StartRelay(&RelayConfig{Peer: "127.0.0.1", Origin: server.URL})
	if err != nil || again != base {
		t.Fatalf("the same server restarted it: %s, %v", again, err)
	}
	if res := fetch(t, relayed, nil); res.StatusCode != http.StatusOK {
		t.Fatalf("lost its URL: %d", res.StatusCode)
	}

	if _, err := StartRelay(&RelayConfig{Peer: "127.0.0.1", Origin: other.URL}); err != nil {
		t.Fatal(err)
	}
	if _, err := RelayURL(server.URL + "/api/a?token=t"); err == nil {
		t.Fatal("still relays the first server")
	}

	StopRelay()
	if _, err := RelayURL(other.URL + "/api/a"); err == nil {
		t.Fatal("registered a URL after stopping")
	}
}

func TestRelayRefusesWhatIsntAnAddressOrServer(t *testing.T) {
	for _, config := range []*RelayConfig{
		{Peer: "kitchen.local", Origin: "http://127.0.0.1:47862"},
		{Peer: "127.0.0.1", Origin: "127.0.0.1:47862"},
		{Peer: "127.0.0.1", Origin: "http://127.0.0.1:47862", HeadersJSON: "[1]"},
	} {
		if _, err := StartRelay(config); err == nil {
			StopRelay()
			t.Fatalf("started for %+v", config)
		}
	}
}
