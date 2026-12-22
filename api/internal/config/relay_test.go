package config

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"strings"
	"testing"
)

func TestLoadRelay(t *testing.T) {
	ec, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, _ := x509.MarshalPKCS8PrivateKey(ec)
	set := map[string]string{
		"YUVA_DATABASE_URL":         "",
		"YUVA_MASTER_KEY":           "",
		"YUVA_LISTEN_ADDR":          "",
		"YUVA_TRUSTED_PROXIES":      "",
		"YUVA_RELAY_SECRET":         strings.Repeat("s", 32),
		"YUVA_RELAY_BLOCKED":        "0198c0de-0000-7000-8000-000000000001, 0198c0de-0000-7000-8000-000000000002",
		"YUVA_RELAY_APNS_KEY":       string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})),
		"YUVA_RELAY_APNS_KEY_ID":    "KEY1234567",
		"YUVA_RELAY_APNS_TEAM_ID":   "TEAM123456",
		"YUVA_RELAY_APNS_BUNDLE_ID": "app.example.yuva",

		"YUVA_RELAY_FCM_SERVICE_ACCOUNT": "",
	}
	load := func(t *testing.T, change map[string]string) (Relay, error) {
		for k, v := range set {
			t.Setenv(k, v)
		}
		for k, v := range change {
			t.Setenv(k, v)
		}
		return LoadRelay()
	}
	t.Run("without a database", func(t *testing.T) {
		c, err := load(t, nil)
		if err != nil {
			t.Fatal(err)
		}
		if c.ListenAddr != ":8080" || len(c.Blocked) != 2 || c.FCM != nil || c.APNs == nil || c.APNs.BundleID != "app.example.yuva" {
			t.Fatalf("got %+v", c)
		}
	})
	for _, c := range []struct {
		name   string
		change map[string]string
		want   string
	}{
		{"no secret", map[string]string{"YUVA_RELAY_SECRET": ""}, "YUVA_RELAY_SECRET is required"},
		{"short secret", map[string]string{"YUVA_RELAY_SECRET": "short"}, "YUVA_RELAY_SECRET is required"},
		{"blocked name", map[string]string{"YUVA_RELAY_BLOCKED": "example"}, "YUVA_RELAY_BLOCKED"},
		{"part of APNs", map[string]string{"YUVA_RELAY_APNS_TEAM_ID": ""}, "together, or none of them"},
		{"not a key", map[string]string{"YUVA_RELAY_APNS_KEY": "AuthKey.p8"}, "YUVA_RELAY_APNS_KEY must be the .p8 file's text"},
		{"not a service account", map[string]string{"YUVA_RELAY_FCM_SERVICE_ACCOUNT": "{}"}, "YUVA_RELAY_FCM_SERVICE_ACCOUNT must be"},
		{"no app", map[string]string{
			"YUVA_RELAY_APNS_KEY": "", "YUVA_RELAY_APNS_KEY_ID": "", "YUVA_RELAY_APNS_TEAM_ID": "", "YUVA_RELAY_APNS_BUNDLE_ID": "",
		}, "a push relay needs"},
	} {
		t.Run(c.name, func(t *testing.T) {
			if _, err := load(t, c.change); err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("got %v, want %q", err, c.want)
			}
		})
	}
}
