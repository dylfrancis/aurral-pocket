package gateway

import (
	"bytes"
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"strings"
	"sync"
	"time"

	"software.sslmate.com/src/go-pkcs12"
)

// What Identity.Sign is asked to do.
const (
	// SignECDSA is an ECDSA signature of the digest, ASN.1 DER encoded.
	SignECDSA = "ecdsa"
	// SignRSAPKCS1 is a PKCS #1 v1.5 signature of the digest, which already
	// carries its DigestInfo prefix: Java's NONEwithRSA.
	SignRSAPKCS1 = "rsa-pkcs1"
	// SignRSARaw is the raw RSA private-key operation on a block as long as the
	// modulus: Java's RSA/ECB/NoPadding with the private key. The gateway pads
	// RSA-PSS itself, which TLS 1.3 requires, since Android's key store can't
	// sign a digest that way.
	SignRSARaw = "rsa-raw"
)

// WrongPassword is ReadPKCS12's error for a password that doesn't open the file.
const WrongPassword = "gateway: the password is wrong"

// Identity is the client certificate the gateway shows a server that asks for
// one (mTLS). On Android the system's key store keeps the private key and the
// gateway only asks it for signatures. ReadPKCS12 makes one from a .p12 file.
type Identity interface {
	// Chain is the certificate and the ones that issued it, as PEM, the
	// certificate first. Asked at every handshake, so one removed from the
	// phone stops being sent.
	Chain() (string, error)
	// Sign signs digest with the private key, as operation (SignECDSA,
	// SignRSAPKCS1 or SignRSARaw) says.
	Sign(digest []byte, operation string) ([]byte, error)
}

// fileIdentity is a .p12 file's certificate. Its key is at hand, so the
// gateway signs with it directly rather than through Sign.
type fileIdentity struct {
	chain string
	key   crypto.Signer
}

func (f *fileIdentity) Chain() (string, error) { return f.chain, nil }

func (f *fileIdentity) Sign([]byte, string) ([]byte, error) {
	return nil, errors.New("gateway: a .p12 certificate's key signs directly")
}

// ReadPKCS12 opens a .p12 or .pfx file: the private key, its certificate, and
// any that issued it. It reads the legacy encryption and OpenSSL 3's default
// AES, which iOS can't import before iOS 18.
func ReadPKCS12(data []byte, password string) (Identity, error) {
	key, leaf, issuers, err := pkcs12.DecodeChain(data, password)
	if errors.Is(err, pkcs12.ErrIncorrectPassword) {
		return nil, errors.New(WrongPassword)
	}
	if err != nil {
		// What went wrong inside the file means nothing to the person reading
		// the message.
		logf("reading a .p12: %v", err)
		return nil, errors.New("gateway: this file doesn't hold a certificate with its private key")
	}
	signer, ok := key.(crypto.Signer)
	if !ok {
		return nil, errors.New("gateway: the file's private key can't sign")
	}
	if public, ok := signer.Public().(interface{ Equal(crypto.PublicKey) bool }); !ok || !public.Equal(leaf.PublicKey) {
		return nil, errors.New("gateway: the file's private key isn't its certificate's")
	}
	var chain bytes.Buffer
	for _, cert := range append([]*x509.Certificate{leaf}, issuers...) {
		pem.Encode(&chain, &pem.Block{Type: "CERTIFICATE", Bytes: cert.Raw})
	}
	return &fileIdentity{chain: chain.String(), key: signer}, nil
}

type description struct {
	// Fingerprint is the certificate's SHA-256, in hex.
	Fingerprint string `json:"fingerprint"`
	// Name is its subject's common name, or the whole subject without one.
	Name string `json:"name"`
	// ExpiresAt is when it stops being valid, in milliseconds since 1970.
	ExpiresAt int64 `json:"expiresAt"`
}

// Describe names a chain's certificate for the app, as JSON.
func Describe(chainPEM string) (string, error) {
	_, leaf, err := parseChain(chainPEM)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(leaf.Raw)
	name := leaf.Subject.CommonName
	if name == "" {
		name = leaf.Subject.String()
	}
	b, err := json.Marshal(description{
		Fingerprint: hex.EncodeToString(sum[:]),
		Name:        name,
		ExpiresAt:   leaf.NotAfter.UnixMilli(),
	})
	return string(b), err
}

func parseChain(chainPEM string) ([][]byte, *x509.Certificate, error) {
	var chain [][]byte
	rest := []byte(chainPEM)
	for {
		var block *pem.Block
		block, rest = pem.Decode(rest)
		if block == nil {
			break
		}
		if block.Type == "CERTIFICATE" {
			chain = append(chain, block.Bytes)
		}
	}
	if len(chain) == 0 {
		return nil, nil, errors.New("gateway: no certificate in the chain")
	}
	leaf, err := x509.ParseCertificate(chain[0])
	if err != nil {
		return nil, nil, fmt.Errorf("gateway: reading the certificate: %w", err)
	}
	return chain, leaf, nil
}

// errCertificateUnavailable wraps why the client certificate couldn't be
// used, as when it was removed from the phone or its key store won't sign.
type errCertificateUnavailable struct{ err error }

func (e *errCertificateUnavailable) Error() string {
	return "gateway: the client certificate can't be used: " + e.err.Error()
}

func (e *errCertificateUnavailable) Unwrap() error { return e.err }

// clientTLS is the TLS setup for the server: the roots to trust it by, when
// the system's aren't the phone's, and the client certificate, if any.
func clientTLS(rootsPEM string, identity Identity) (*tls.Config, error) {
	if rootsPEM == "" && identity == nil {
		return nil, nil
	}
	config := &tls.Config{}
	if rootsPEM != "" {
		roots := x509.NewCertPool()
		if !roots.AppendCertsFromPEM([]byte(rootsPEM)) {
			return nil, errors.New("gateway: no certificate in RootsPEM")
		}
		config.RootCAs = roots
	}
	if identity != nil {
		// Sent whatever the server says it accepts, as a browser would: the
		// server decides.
		config.GetClientCertificate = func(*tls.CertificateRequestInfo) (*tls.Certificate, error) {
			return certificateOf(identity)
		}
	}
	return config, nil
}

func certificateOf(identity Identity) (*tls.Certificate, error) {
	chainPEM, err := identity.Chain()
	if err != nil {
		return nil, &errCertificateUnavailable{err}
	}
	chain, leaf, err := parseChain(chainPEM)
	if err != nil {
		return nil, &errCertificateUnavailable{err}
	}
	if file, ok := identity.(*fileIdentity); ok {
		return &tls.Certificate{Certificate: chain, PrivateKey: file.key, Leaf: leaf}, nil
	}
	cert := &tls.Certificate{
		Certificate: chain,
		PrivateKey:  &storeSigner{public: leaf.PublicKey, identity: identity},
		Leaf:        leaf,
	}
	switch leaf.PublicKey.(type) {
	case *rsa.PublicKey:
		cert.SupportedSignatureAlgorithms = []tls.SignatureScheme{
			tls.PSSWithSHA256, tls.PSSWithSHA384, tls.PSSWithSHA512,
			tls.PKCS1WithSHA256, tls.PKCS1WithSHA384, tls.PKCS1WithSHA512,
		}
	case *ecdsa.PublicKey:
		cert.SupportedSignatureAlgorithms = []tls.SignatureScheme{
			tls.ECDSAWithP256AndSHA256, tls.ECDSAWithP384AndSHA384, tls.ECDSAWithP521AndSHA512,
		}
	default:
		return nil, &errCertificateUnavailable{fmt.Errorf("a %T key isn't supported", leaf.PublicKey)}
	}
	return cert, nil
}

// storeSigner signs with a key the phone's key store keeps, through the
// identity. Every signature is checked before it's sent, so a key store that
// signs wrongly fails here, with a reason, rather than as a refusal from the
// server.
type storeSigner struct {
	public   crypto.PublicKey
	identity Identity
}

func (s *storeSigner) Public() crypto.PublicKey { return s.public }

func (s *storeSigner) Sign(random io.Reader, digest []byte, opts crypto.SignerOpts) ([]byte, error) {
	sig, err := s.sign(random, digest, opts)
	if err != nil {
		return nil, &errCertificateUnavailable{err}
	}
	return sig, nil
}

func (s *storeSigner) sign(random io.Reader, digest []byte, opts crypto.SignerOpts) ([]byte, error) {
	switch public := s.public.(type) {
	case *ecdsa.PublicKey:
		sig, err := s.identity.Sign(digest, SignECDSA)
		if err != nil {
			return nil, err
		}
		if !ecdsa.VerifyASN1(public, digest, sig) {
			return nil, errBadSignature
		}
		return sig, nil
	case *rsa.PublicKey:
		hash := opts.HashFunc()
		if pss, ok := opts.(*rsa.PSSOptions); ok {
			if pss.SaltLength != rsa.PSSSaltLengthEqualsHash {
				return nil, errors.New("gateway: unsupported RSA-PSS salt length")
			}
			block, err := encodePSS(random, digest, hash, public)
			if err != nil {
				return nil, err
			}
			sig, err := s.identity.Sign(block, SignRSARaw)
			if err != nil {
				return nil, err
			}
			sig = leftPad(sig, (public.N.BitLen()+7)/8)
			if rsa.VerifyPSS(public, hash, digest, sig, pss) != nil {
				return nil, errBadSignature
			}
			return sig, nil
		}
		prefix, ok := digestInfoPrefixes[hash]
		if !ok {
			return nil, fmt.Errorf("gateway: unsupported hash %v", hash)
		}
		sig, err := s.identity.Sign(append(append([]byte{}, prefix...), digest...), SignRSAPKCS1)
		if err != nil {
			return nil, err
		}
		sig = leftPad(sig, (public.N.BitLen()+7)/8)
		if rsa.VerifyPKCS1v15(public, hash, digest, sig) != nil {
			return nil, errBadSignature
		}
		return sig, nil
	}
	return nil, fmt.Errorf("gateway: a %T key isn't supported", s.public)
}

var errBadSignature = errors.New("gateway: the key store's signature doesn't verify")

// The DER prefixes PKCS #1 v1.5 puts before a digest (RFC 8017, 9.2).
var digestInfoPrefixes = map[crypto.Hash][]byte{
	crypto.SHA256: {0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20},
	crypto.SHA384: {0x30, 0x41, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x02, 0x05, 0x00, 0x04, 0x30},
	crypto.SHA512: {0x30, 0x51, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x03, 0x05, 0x00, 0x04, 0x40},
}

// encodePSS is EMSA-PSS encoding (RFC 8017, 9.1.1) with a salt as long as the
// hash, left-padded to the modulus's length for the raw RSA operation.
func encodePSS(random io.Reader, digest []byte, hash crypto.Hash, public *rsa.PublicKey) ([]byte, error) {
	hLen := hash.Size()
	if len(digest) != hLen {
		return nil, errors.New("gateway: the digest doesn't match its hash")
	}
	emBits := public.N.BitLen() - 1
	emLen := (emBits + 7) / 8
	if emLen < 2*hLen+2 {
		return nil, errors.New("gateway: the RSA key is too short for RSA-PSS")
	}
	salt := make([]byte, hLen)
	if _, err := io.ReadFull(random, salt); err != nil {
		return nil, err
	}
	h := hash.New()
	h.Write(make([]byte, 8))
	h.Write(digest)
	h.Write(salt)
	mHash := h.Sum(nil)

	db := make([]byte, emLen-hLen-1)
	db[len(db)-hLen-1] = 0x01
	copy(db[len(db)-hLen:], salt)
	mask := mgf1(mHash, len(db), hash)
	for i := range db {
		db[i] ^= mask[i]
	}
	db[0] &= 0xff >> (8*emLen - emBits)

	em := append(append(db, mHash...), 0xbc)
	return leftPad(em, (public.N.BitLen()+7)/8), nil
}

func mgf1(seed []byte, length int, hash crypto.Hash) []byte {
	var out []byte
	for counter := uint32(0); len(out) < length; counter++ {
		h := hash.New()
		h.Write(seed)
		h.Write([]byte{byte(counter >> 24), byte(counter >> 16), byte(counter >> 8), byte(counter)})
		out = h.Sum(out)
	}
	return out[:length]
}

func leftPad(b []byte, size int) []byte {
	if len(b) >= size {
		return b
	}
	return append(make([]byte, size-len(b)), b...)
}

// refusedAlerts are the TLS alerts a server sends when it won't take the
// client certificate, or got none, as the text Go gives the error. OpenSSL
// answers a missing one over TLS 1.2 with a bare handshake failure (40).
var refusedAlerts = func() []string {
	var texts []string
	for _, alert := range []tls.AlertError{40, 42, 43, 44, 45, 46, 48, 49, 116} {
		texts = append(texts, "remote error: "+alert.Error())
	}
	return texts
}()

// certificateRefusal is the gateway's reason for a request the TLS setup
// failed, or "" when it wasn't that.
func certificateRefusal(err error, withCertificate bool) string {
	var unavailable *errCertificateUnavailable
	// TLS 1.3 keeps only the text of a signing error.
	if errors.As(err, &unavailable) || strings.Contains(err.Error(), "tls: failed to sign handshake") {
		return "certificate-unavailable"
	}
	var verification *tls.CertificateVerificationError
	var authority x509.UnknownAuthorityError
	var host x509.HostnameError
	var invalid x509.CertificateInvalidError
	if errors.As(err, &verification) || errors.As(err, &authority) ||
		errors.As(err, &host) || errors.As(err, &invalid) {
		return "server-untrusted"
	}
	text := err.Error()
	for _, alert := range refusedAlerts {
		if !strings.Contains(text, alert) {
			continue
		}
		if withCertificate {
			return "certificate-refused"
		}
		return "certificate-needed"
	}
	return ""
}

// refusalProbe finds out why a server turned a request away when the request
// saw only the connection close. A server that refuses the client certificate
// (or got none) over TLS 1.3 sends its alert right after the handshake, and a
// request whose write fails first, with a broken pipe or a reset, never reads
// it. The probe reads before it writes anything, so it gets the alert.
type refusalProbe struct {
	upstream        *url.URL
	dial            dialFunc
	config          *tls.Config
	withCertificate bool

	mu     sync.Mutex
	last   time.Time
	reason string
}

// probeEvery is how often failing requests probe again. Those in between, as
// when every request in flight fails at once, share the last answer.
const probeEvery = 2 * time.Second

// why is the gateway's reason for the refusal, or "" when the probe finds none.
func (p *refusalProbe) why(err error) string {
	var op *net.OpError
	if p.upstream.Scheme != "https" || (errors.As(err, &op) && op.Op == "dial") {
		return ""
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if time.Since(p.last) >= probeEvery {
		p.reason = p.probe()
		p.last = time.Now()
	}
	return p.reason
}

func (p *refusalProbe) probe() string {
	ctx, cancel := context.WithTimeout(context.Background(), dialTimeout)
	defer cancel()
	port := p.upstream.Port()
	if port == "" {
		port = "443"
	}
	raw, err := p.dial(ctx, "tcp", net.JoinHostPort(p.upstream.Hostname(), port))
	if err != nil {
		return ""
	}
	defer raw.Close()
	config := &tls.Config{}
	if p.config != nil {
		config = p.config.Clone()
	}
	config.ServerName = p.upstream.Hostname()
	config.NextProtos = nil
	conn := tls.Client(raw, config)
	if err := conn.HandshakeContext(ctx); err != nil {
		return certificateRefusal(err, p.withCertificate)
	}
	// A server that took the certificate waits for a request, so the read
	// times out and says nothing.
	conn.SetReadDeadline(time.Now().Add(time.Second))
	if _, err := conn.Read(make([]byte, 1)); err != nil {
		return certificateRefusal(err, p.withCertificate)
	}
	return ""
}
