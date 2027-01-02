package main

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/rsa"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/x509"
	"encoding/asn1"
	"encoding/base64"
	"encoding/json"
	"log"
	"math/big"
	"slices"
	"strings"
	"time"
)

// The host's pass (docs/server.md, "The host's pass"): with HOST_PASS a group
// starts a ride once one of them has one, and then it is free for all. It is a
// subscription of the App Store or Google Play. The phone sends what the store
// signed, and the server checks the signature itself: it asks no store, and
// keeps only until when the group may ride.

const (
	appID       = "nl.yannie.waaier"      // the app, at both stores
	passProduct = "nl.yannie.waaier.host" // the subscription, at both: a month each time
	passGrace   = 24 * time.Hour          // a renewal may come a little late
	playFor     = 8 * 24 * time.Hour      // Google's has no end in it: for the next weekly ride too, once its phone has shown it
	passEvery   = time.Second             // one rider shows one at most once in this long
	maxProof    = 16 << 10
)

// proof is what a store signed: Apple's transaction, a JWS, or Google's
// purchase, JSON, with its signature beside it.
type proof struct {
	Store string `json:"store"`
	Text  string `json:"text"`
	Sig   string `json:"sig"`
}

// payer checks them; nil: nobody needs a pass here.
type payer struct {
	apple *x509.CertPool
	play  *rsa.PublicKey // nil: no purchase of Google's counts
}

// newPayer: play is Google's licence key of the app (PLAY_KEY), base64.
func newPayer(on bool, play string) *payer {
	if !on {
		return nil
	}
	p := &payer{apple: x509.NewCertPool()}
	p.apple.AppendCertsFromPEM([]byte(appleRoot))
	if play = strings.Join(strings.Fields(play), ""); play != "" {
		der, err := base64.StdEncoding.DecodeString(play)
		if err == nil {
			var k any
			if k, err = x509.ParsePKIXPublicKey(der); err == nil {
				p.play, _ = k.(*rsa.PublicKey)
			}
		}
		if p.play == nil {
			log.Print("PLAY_KEY is no licence key of Google Play; no pass bought there counts")
		}
	}
	return p
}

// until: how long a group may ride on this proof; zero when it is none, or over.
func (p *payer) until(x *proof, now time.Time) time.Time {
	var end time.Time
	if x != nil && len(x.Text) <= maxProof && len(x.Sig) <= maxProof {
		switch x.Store {
		case "apple":
			end = p.ofApple(x.Text)
		case "google":
			end = p.ofGoogle(x, now)
		}
	}
	if !end.After(now) {
		return time.Time{}
	}
	return end
}

// ofApple: a transaction as StoreKit signs it. Its certificates come along,
// and lead to Apple's root; two of them say that they are for this. One of
// Apple's test shop counts too: TestFlight and Apple's reviewers buy there.
func (p *payer) ofApple(jws string) (end time.Time) {
	part := strings.Split(jws, ".")
	if len(part) != 3 {
		return
	}
	var head struct {
		Alg string   `json:"alg"`
		X5c [][]byte `json:"x5c"`
	}
	var t struct {
		BundleID   string `json:"bundleId"`
		ProductID  string `json:"productId"`
		Expires    int64  `json:"expiresDate"`
		Revoked    int64  `json:"revocationDate"`
		SignedDate int64  `json:"signedDate"`
	}
	sig, err := base64.RawURLEncoding.DecodeString(part[2])
	if err != nil || len(sig) != 64 || !decoded(part[0], &head) || !decoded(part[1], &t) || head.Alg != "ES256" || len(head.X5c) != 3 {
		return
	}
	leaf, err := x509.ParseCertificate(head.X5c[0])
	if err != nil {
		return
	}
	mid, err := x509.ParseCertificate(head.X5c[1])
	if err != nil || !marked(leaf, 6, 11, 1) || !marked(mid, 6, 2, 1) {
		return
	}
	via := x509.NewCertPool()
	via.AddCert(mid)
	if _, err = leaf.Verify(x509.VerifyOptions{Roots: p.apple, Intermediates: via, CurrentTime: time.UnixMilli(t.SignedDate), KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageAny}}); err != nil {
		return
	}
	key, ok := leaf.PublicKey.(*ecdsa.PublicKey)
	sum := sha256.Sum256([]byte(part[0] + "." + part[1]))
	if !ok || !ecdsa.Verify(key, sum[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		return
	}
	if t.BundleID != appID || t.ProductID != passProduct || t.Revoked != 0 || t.Expires == 0 {
		return
	}
	return time.UnixMilli(t.Expires).Add(passGrace)
}

// decoded: a part of a JWS, read into v.
func decoded(part string, v any) bool {
	b, err := base64.RawURLEncoding.DecodeString(part)
	return err == nil && json.Unmarshal(b, v) == nil
}

// marked: Apple's own extension 1.2.840.113635.100.<id> is in the certificate.
func marked(c *x509.Certificate, id ...int) bool {
	want := append(asn1.ObjectIdentifier{1, 2, 840, 113635, 100}, id...)
	for _, e := range c.Extensions {
		if e.Id.Equal(want) {
			return true
		}
	}
	return false
}

// ofGoogle: a purchase as Play signs it for this app. The phone gets one only
// while the subscription runs; when it ends is not in it, so it counts for
// playFor from now.
func (p *payer) ofGoogle(x *proof, now time.Time) (end time.Time) {
	sig, err := base64.StdEncoding.DecodeString(x.Sig)
	sum := sha1.Sum([]byte(x.Text))
	if err != nil || p.play == nil || rsa.VerifyPKCS1v15(p.play, crypto.SHA1, sum[:], sig) != nil {
		return
	}
	var t struct {
		PackageName string   `json:"packageName"`
		ProductID   string   `json:"productId"`
		ProductIDs  []string `json:"productIds"`
		State       int      `json:"purchaseState"` // 0: paid
	}
	if json.Unmarshal([]byte(x.Text), &t) != nil || t.PackageName != appID || t.ProductID != passProduct && !slices.Contains(t.ProductIDs, passProduct) || t.State != 0 {
		return
	}
	return now.Add(playFor)
}

// unpaid: this group needs a pass before it starts a ride. A club of CLUBS
// does not: who runs the server gave it its place.
func (r *room) unpaid(now time.Time) bool {
	return r.hub.payer != nil && !r.fixed && !now.Before(r.paid)
}

// pay: a rider of the group showed a pass; whose it is, nobody hears. Said no
// to only who shows one that does not count.
func (r *room) pay(p *rider, x *proof, now time.Time) bool {
	if r.hub.payer == nil || now.Sub(p.showed) < passEvery {
		return false
	}
	p.showed = now
	end := r.hub.payer.until(x, now)
	if end.IsZero() {
		p.tell(mustJSON(map[string]string{"t": "no", "code": "pass"}))
		return false
	}
	if !end.After(r.paid) {
		return false
	}
	r.paid = end
	return true
}

// appleRoot is Apple Root CA - G3 (apple.com/certificateauthority), SHA-256
// 63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179.
const appleRoot = `-----BEGIN CERTIFICATE-----
MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwS
QXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9u
IEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcN
MTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBS
b290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9y
aXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49
AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtf
TjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517
IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySr
MA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gA
MGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4
at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM
6BgD56KyKA==
-----END CERTIFICATE-----
`
