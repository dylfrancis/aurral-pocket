package gateway

import (
	"bytes"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha512"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"software.sslmate.com/src/go-pkcs12"
)

// authority issues client certificates, as a home lab's own CA would.
type authority struct {
	cert *x509.Certificate
	key  crypto.Signer
}

func newAuthority(t *testing.T) *authority {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber:          big.NewInt(1),
		Subject:               pkix.Name{CommonName: "Home Lab CA"},
		NotBefore:             time.Now().Add(-time.Hour),
		NotAfter:              time.Now().Add(24 * time.Hour),
		IsCA:                  true,
		BasicConstraintsValid: true,
		KeyUsage:              x509.KeyUsageCertSign,
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, key.Public(), key)
	if err != nil {
		t.Fatal(err)
	}
	cert, _ := x509.ParseCertificate(der)
	return &authority{cert: cert, key: key}
}

// issue makes a client certificate for a key of the given kind.
func (a *authority) issue(t *testing.T, kind string) (*x509.Certificate, crypto.Signer) {
	t.Helper()
	var key crypto.Signer
	var err error
	switch kind {
	case "rsa":
		key, err = rsa.GenerateKey(rand.Reader, 2048)
	case "p256":
		key, err = ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	case "p384":
		key, err = ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	}
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(2),
		Subject:      pkix.Name{CommonName: "Dylan's iPhone"},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Date(2027, 6, 1, 0, 0, 0, 0, time.UTC),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, template, a.cert, key.Public(), a.key)
	if err != nil {
		t.Fatal(err)
	}
	cert, _ := x509.ParseCertificate(der)
	return cert, key
}

func pemOf(certs ...*x509.Certificate) string {
	var b bytes.Buffer
	for _, cert := range certs {
		pem.Encode(&b, &pem.Block{Type: "CERTIFICATE", Bytes: cert.Raw})
	}
	return b.String()
}

// keyStore stands in for Android's: it signs the way NONEwithECDSA,
// NONEwithRSA and RSA/ECB/NoPadding do, and never hands out the key.
type keyStore struct {
	chain    string
	key      crypto.Signer
	chainErr error
	// corrupt flips a bit in every signature.
	corrupt bool
}

func (k *keyStore) Chain() (string, error) { return k.chain, k.chainErr }

func (k *keyStore) Sign(digest []byte, operation string) ([]byte, error) {
	var sig []byte
	var err error
	switch key := k.key.(type) {
	case *ecdsa.PrivateKey:
		if operation != SignECDSA {
			return nil, fmt.Errorf("%s with an EC key", operation)
		}
		sig, err = ecdsa.SignASN1(rand.Reader, key, digest)
	case *rsa.PrivateKey:
		switch operation {
		case SignRSAPKCS1:
			sig, err = rsa.SignPKCS1v15(rand.Reader, key, 0, digest)
		case SignRSARaw:
			sig = new(big.Int).Exp(new(big.Int).SetBytes(digest), key.D, key.N).Bytes()
		default:
			return nil, fmt.Errorf("%s with an RSA key", operation)
		}
	}
	if err == nil && k.corrupt {
		sig[len(sig)-1] ^= 1
	}
	return sig, err
}

// mtlsServer answers only clients with a certificate the CA issued.
func mtlsServer(t *testing.T, ca *authority, maxVersion uint16) *httptest.Server {
	t.Helper()
	clientCAs := x509.NewCertPool()
	clientCAs.AddCert(ca.cert)
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, r.TLS.PeerCertificates[0].Subject.CommonName)
	}))
	server.EnableHTTP2 = true
	server.TLS = &tls.Config{
		ClientAuth: tls.RequireAndVerifyClientCert,
		ClientCAs:  clientCAs,
		MaxVersion: maxVersion,
	}
	server.StartTLS()
	t.Cleanup(server.Close)
	return server
}

// startDirect starts the gateway without a tailnet, the way the app does for
// a client certificate, trusting the test server's own certificate.
func startDirect(t *testing.T, server *httptest.Server, identity Identity) string {
	t.Helper()
	port, err := Start(&Config{Upstream: server.URL, RootsPEM: pemOf(server.Certificate())}, identity)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { Stop() })
	return fmt.Sprintf("http://127.0.0.1:%d", port)
}

func body(t *testing.T, url string) string {
	t.Helper()
	res, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var b bytes.Buffer
	b.ReadFrom(res.Body)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("got %d %s %q", res.StatusCode, res.Header.Get(GatewayHeader), b.String())
	}
	return b.String()
}

func TestShowsAKeyStoresCertificateToTheServer(t *testing.T) {
	ca := newAuthority(t)
	for _, kind := range []string{"rsa", "p256", "p384"} {
		for _, version := range []uint16{tls.VersionTLS12, tls.VersionTLS13} {
			t.Run(fmt.Sprintf("%s %s", kind, tls.VersionName(version)), func(t *testing.T) {
				server := mtlsServer(t, ca, version)
				cert, key := ca.issue(t, kind)
				base := startDirect(t, server, &keyStore{chain: pemOf(cert, ca.cert), key: key})
				if got := body(t, base+"/api/health"); got != "Dylan's iPhone" {
					t.Fatalf("the server saw %q", got)
				}
			})
		}
	}
}

func TestSignsPKCS1ForServersWithoutRSAPSS(t *testing.T) {
	ca := newAuthority(t)
	cert, key := ca.issue(t, "rsa")
	signer := &storeSigner{public: cert.PublicKey, identity: &keyStore{key: key}}
	digest := sha512.Sum384([]byte("handshake"))
	sig, err := signer.Sign(rand.Reader, digest[:], crypto.SHA384)
	if err != nil {
		t.Fatal(err)
	}
	if err := rsa.VerifyPKCS1v15(cert.PublicKey.(*rsa.PublicKey), crypto.SHA384, digest[:], sig); err != nil {
		t.Fatal(err)
	}
}

func TestReadsP12FilesOldAndNew(t *testing.T) {
	ca := newAuthority(t)
	server := mtlsServer(t, ca, 0)
	for name, encoder := range map[string]*pkcs12.Encoder{
		// OpenSSL 3's default, which iOS before 18 can't import.
		"AES":  pkcs12.Modern2023,
		"3DES": pkcs12.LegacyDES,
	} {
		t.Run(name, func(t *testing.T) {
			cert, key := ca.issue(t, "rsa")
			data, err := encoder.Encode(key, cert, []*x509.Certificate{ca.cert}, "hunter2")
			if err != nil {
				t.Fatal(err)
			}
			if _, err := ReadPKCS12(data, "wrong"); err == nil || err.Error() != WrongPassword {
				t.Fatalf("a wrong password gave %v", err)
			}
			identity, err := ReadPKCS12(data, "hunter2")
			if err != nil {
				t.Fatal(err)
			}
			base := startDirect(t, server, identity)
			if got := body(t, base+"/"); got != "Dylan's iPhone" {
				t.Fatalf("the server saw %q", got)
			}
		})
	}
}

func TestSaysAFileWithoutAKeyIsNoUse(t *testing.T) {
	ca := newAuthority(t)
	cert, _ := ca.issue(t, "rsa")
	data, err := pkcs12.Modern2023.EncodeTrustStore([]*x509.Certificate{cert}, "hunter2")
	if err != nil {
		t.Fatal(err)
	}
	_, err = ReadPKCS12(data, "hunter2")
	if err == nil || err.Error() != "gateway: this file doesn't hold a certificate with its private key" {
		t.Fatalf("got %v", err)
	}
}

func TestDescribesTheCertificateForTheApp(t *testing.T) {
	ca := newAuthority(t)
	cert, _ := ca.issue(t, "p256")
	got, err := Describe(pemOf(cert, ca.cert))
	if err != nil {
		t.Fatal(err)
	}
	var d map[string]any
	json.Unmarshal([]byte(got), &d)
	if d["name"] != "Dylan's iPhone" || d["expiresAt"] != float64(1811808000000) || len(d["fingerprint"].(string)) != 64 {
		t.Fatalf("got %s", got)
	}
}

func TestTellsTheAppWhyTheCertificateFailed(t *testing.T) {
	ca := newAuthority(t)
	cert, key := ca.issue(t, "p256")
	stranger := newAuthority(t)
	strangerCert, strangerKey := stranger.issue(t, "rsa")

	for _, version := range []uint16{tls.VersionTLS12, tls.VersionTLS13} {
		cases := []struct {
			name     string
			identity Identity
			roots    func(*httptest.Server) string
			want     string
		}{
			{"none at all", nil, nil, "certificate-needed"},
			{"another CA's certificate", &keyStore{chain: pemOf(strangerCert), key: strangerKey}, nil, "certificate-refused"},
			{"removed from the phone", &keyStore{chainErr: errors.New("no alias")}, nil, "certificate-unavailable"},
			{"a key store that signs wrongly", &keyStore{chain: pemOf(cert), key: key, corrupt: true}, nil, "certificate-unavailable"},
			{"a server the phone doesn't trust", &keyStore{chain: pemOf(cert), key: key}, func(*httptest.Server) string { return pemOf(ca.cert) }, "server-untrusted"},
		}
		for _, c := range cases {
			t.Run(fmt.Sprintf("%s %s", c.name, tls.VersionName(version)), func(t *testing.T) {
				server := mtlsServer(t, ca, version)
				roots := pemOf(server.Certificate())
				if c.roots != nil {
					roots = c.roots(server)
				}
				port, err := Start(&Config{Upstream: server.URL, RootsPEM: roots}, c.identity)
				if err != nil {
					t.Fatal(err)
				}
				t.Cleanup(func() { Stop() })
				res, err := get(t, fmt.Sprintf("http://127.0.0.1:%d/api/health", port))
				wantGateway(t, res, err, c.want)
			})
		}
	}
}

func TestRefusesToStartAgainWithAnotherCertificate(t *testing.T) {
	ca := newAuthority(t)
	server := mtlsServer(t, ca, 0)
	cert, key := ca.issue(t, "p256")
	identity := &keyStore{chain: pemOf(cert), key: key}
	config := &Config{Upstream: server.URL, RootsPEM: pemOf(server.Certificate()), Certificate: "a"}
	port, err := Start(config, identity)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { Stop() })

	if again, err := Start(config, identity); err != nil || again != port {
		t.Fatalf("the same start gave %d, %v", again, err)
	}
	other := *config
	other.Certificate = "b"
	if _, err := Start(&other, identity); err == nil {
		t.Fatal("answered a start for another certificate with the running gateway")
	}
}

func TestMarksAServerItCantReachStraight(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(ok))
	url, roots := server.URL, pemOf(server.Certificate())
	server.Close()
	port, err := Start(&Config{Upstream: url, RootsPEM: roots}, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { Stop() })
	res, err := get(t, fmt.Sprintf("http://127.0.0.1:%d/", port))
	wantGateway(t, res, err, "server-unreachable")
}

func TestRefusesACertificateForPlainHTTP(t *testing.T) {
	ca := newAuthority(t)
	cert, key := ca.issue(t, "p256")
	_, err := Start(&Config{Upstream: "http://aurral.lan"}, &keyStore{chain: pemOf(cert), key: key})
	if err == nil {
		Stop()
		t.Fatal("started")
	}
}

func TestForgettingANodeLeavesTheCertificateGatewayRunning(t *testing.T) {
	ca := newAuthority(t)
	server := mtlsServer(t, ca, 0)
	cert, key := ca.issue(t, "p256")
	base := startDirect(t, server, &keyStore{chain: pemOf(cert), key: key})

	if err := Forget(t.TempDir(), ""); err != nil {
		t.Fatal(err)
	}
	if got := body(t, base+"/"); got != "Dylan's iPhone" {
		t.Fatalf("the server saw %q", got)
	}
}
