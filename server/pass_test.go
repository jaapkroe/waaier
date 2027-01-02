package main

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/asn1"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"strings"
	"testing"
	"time"
)

// store signs as Apple does: a root, one between, a leaf, each with its mark
// unless plain says otherwise.
type store struct {
	root *x509.Certificate
	x5c  [][]byte
	key  *ecdsa.PrivateKey
}

func newStore(t *testing.T, now time.Time, plain bool) *store {
	t.Helper()
	s := &store{}
	var up *x509.Certificate
	var upKey *ecdsa.PrivateKey
	for i, id := range [][]int{nil, {6, 2, 1}, {6, 11, 1}} {
		key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		c := &x509.Certificate{SerialNumber: big.NewInt(int64(i + 1)), Subject: pkix.Name{CommonName: fmt.Sprint("c", i)},
			NotBefore: now.Add(-time.Hour), NotAfter: now.Add(time.Hour), IsCA: i < 2, BasicConstraintsValid: true}
		if id != nil && !plain {
			c.ExtraExtensions = []pkix.Extension{{Id: append(asn1.ObjectIdentifier{1, 2, 840, 113635, 100}, id...), Value: []byte{5, 0}}}
		}
		if up == nil {
			up, upKey = c, key
		}
		der, err := x509.CreateCertificate(rand.Reader, c, up, &key.PublicKey, upKey)
		if err != nil {
			t.Fatal(err)
		}
		if c, err = x509.ParseCertificate(der); err != nil {
			t.Fatal(err)
		}
		s.x5c = append([][]byte{der}, s.x5c...)
		up, upKey, s.key = c, key, key
		if i == 0 {
			s.root = c
		}
	}
	return s
}

func (s *store) jws(t *testing.T, payload map[string]any) string {
	t.Helper()
	enc := func(v any) string { return base64.RawURLEncoding.EncodeToString(mustJSON(v)) }
	text := enc(map[string]any{"alg": "ES256", "x5c": s.x5c}) + "." + enc(payload)
	sum := sha256.Sum256([]byte(text))
	a, b, err := ecdsa.Sign(rand.Reader, s.key, sum[:])
	if err != nil {
		t.Fatal(err)
	}
	sig := make([]byte, 64)
	a.FillBytes(sig[:32])
	b.FillBytes(sig[32:])
	return text + "." + base64.RawURLEncoding.EncodeToString(sig)
}

// What a store signed counts until the month is over; what anyone else
// signed, for another app or product, given back or changed, does not.
func TestPassProofs(t *testing.T) {
	now := time.Now()
	shop, other := newStore(t, now, false), newStore(t, now, false)
	p := newPayer(true, "")
	p.apple.AddCert(shop.root)
	bought := func(change map[string]any) map[string]any {
		m := map[string]any{"bundleId": appID, "productId": passProduct, "expiresDate": now.Add(time.Hour).UnixMilli(), "signedDate": now.UnixMilli()}
		for k, v := range change {
			m[k] = v
		}
		return m
	}
	good := shop.jws(t, bought(nil))
	if end := p.until(&proof{Store: "apple", Text: good}, now); end.Sub(now).Round(time.Minute) != time.Hour+passGrace {
		t.Errorf("a good one until %v", end)
	}
	part := strings.Split(good, ".")
	changed := part[0] + "." + base64.RawURLEncoding.EncodeToString(mustJSON(bought(map[string]any{"expiresDate": now.Add(1000 * time.Hour).UnixMilli()}))) + "." + part[2]
	marks := newStore(t, now, true)
	p.apple.AddCert(marks.root)
	for what, text := range map[string]string{
		"over":            shop.jws(t, bought(map[string]any{"expiresDate": now.Add(-2 * passGrace).UnixMilli()})),
		"without an end":  shop.jws(t, bought(map[string]any{"expiresDate": 0})),
		"given back":      shop.jws(t, bought(map[string]any{"revocationDate": now.UnixMilli()})),
		"another app":     shop.jws(t, bought(map[string]any{"bundleId": "org.example"})),
		"another product": shop.jws(t, bought(map[string]any{"productId": "x"})),
		"another signer":  other.jws(t, bought(nil)),
		"without marks":   marks.jws(t, bought(nil)),
		"changed":         changed,
		"nothing":         "",
	} {
		if end := p.until(&proof{Store: "apple", Text: text}, now); !end.IsZero() {
			t.Errorf("%s: counts until %v", what, end)
		}
	}

	// Google's: signed with the app's licence key.
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	der, _ := x509.MarshalPKIXPublicKey(&key.PublicKey)
	p = newPayer(true, base64.StdEncoding.EncodeToString(der))
	play := func(m map[string]any) *proof {
		b, _ := json.Marshal(m)
		sum := sha1.Sum(b)
		sig, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA1, sum[:])
		if err != nil {
			t.Fatal(err)
		}
		return &proof{Store: "google", Text: string(b), Sig: base64.StdEncoding.EncodeToString(sig)}
	}
	x := play(map[string]any{"packageName": appID, "productId": passProduct, "purchaseState": 0})
	if end := p.until(x, now); end != now.Add(playFor) {
		t.Errorf("Google's until %v", end)
	}
	x.Text += " "
	for what, x := range map[string]*proof{"changed": x, "none": nil,
		"another app":     play(map[string]any{"packageName": "org.example", "productId": passProduct}),
		"not paid yet":    play(map[string]any{"packageName": appID, "productId": passProduct, "purchaseState": 4}),
		"another product": play(map[string]any{"packageName": appID, "productIds": []string{"x"}})} {
		if end := p.until(x, now); !end.IsZero() {
			t.Errorf("Google's, %s: counts until %v", what, end)
		}
	}
	if p := newPayer(true, ""); !p.until(play(map[string]any{"packageName": appID, "productId": passProduct}), now).IsZero() {
		t.Error("Google's counts without its key")
	}
}

// With HOST_PASS a group starts once one of them, the host or not, has shown a
// pass; it stays so for the group when they go. Without it, and in a club of
// CLUBS, nobody needs one.
func TestPassStartsTheGroup(t *testing.T) {
	now := time.Now()
	shop := newStore(t, now, false)
	s, h := serve(t, func(c *config) { c.HostPass, c.Clubs = true, clubs("dinsdagteam") })
	h.payer.apple.AddCert(shop.root)
	pass := func(end time.Time) string {
		return `{"t":"pass","pass":{"store":"apple","text":"` + shop.jws(t, map[string]any{"bundleId": appID, "productId": passProduct,
			"expiresDate": end.UnixMilli(), "signedDate": now.UnixMilli()}) + `"}}`
	}
	ride := func(v *view) bool { return v.T == "room" && v.Room.Phase == "ride" }
	no := func(code string) func(*view) bool { return func(v *view) bool { return v.T == "no" && v.Code == code } }

	host := join(t, s, "", "", "Anna")
	guest := join(t, s, host.code, "", "Bram")
	host.say(`{"t":"start"}`)
	host.until("a no: nobody has a pass", no("unpaid"))
	guest.say(pass(now.Add(-2 * passGrace)))
	guest.until("a no: that one is over", no("pass"))
	r := h.find(host.code)
	r.mu.Lock()
	r.byID(guest.me).showed = time.Time{} // no need to wait for the next
	r.mu.Unlock()
	guest.say(pass(now.Add(time.Hour)))
	guest.said()
	guest.say(`{"t":"leave"}`)
	host.say(`{"t":"start"}`)
	host.until("the ride, on the guest's pass", ride)

	club := join(t, s, "dinsdagteam", "", "Cas")
	club.say(`{"t":"start"}`)
	club.until("a club of CLUBS rides", ride)

	s, _ = serve(t)
	free := join(t, s, "", "", "Dina")
	free.say(`{"t":"start"}`)
	free.until("without HOST_PASS anyone rides", ride)
}
