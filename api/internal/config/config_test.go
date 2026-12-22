package config

import (
	"slices"
	"strings"
	"testing"
)

func TestAnalyticsMonthlyEventsDefault(t *testing.T) {
	for _, tc := range []struct {
		env    string
		signup bool
		want   int64
	}{
		{"", false, 1000000},
		{"", true, 1000000},
		{"250000", false, 250000},
		{"0", false, 0},
	} {
		t.Setenv("YUVA_ANALYTICS_MONTHLY_EVENTS", tc.env)
		c := Config{SignupOpen: tc.signup}
		if err := c.loadAnalytics(); err != nil {
			t.Fatal(err)
		}
		if c.Analytics.MonthlyEvents != tc.want {
			t.Errorf("env %q signup %v: %d, want %d", tc.env, tc.signup, c.Analytics.MonthlyEvents, tc.want)
		}
	}
}

func TestSESSettings(t *testing.T) {
	const secret = "s3cr3t/value+that-must-not-leak"
	full := map[string]string{
		"YUVA_SES_REGION": "eu-west-1", "YUVA_SES_ACCESS_KEY_ID": "AKIAEXAMPLEEXAMPLE12",
		"YUVA_SES_SECRET_ACCESS_KEY": secret, "YUVA_SES_CONFIGURATION_SET": "yuva-events", "YUVA_SES_TENANT_PREFIX": "",
	}
	for _, tc := range []struct {
		name    string
		change  map[string]string
		enabled bool
		prefix  string
		fails   bool
	}{
		{name: "none", change: map[string]string{"YUVA_SES_REGION": "", "YUVA_SES_ACCESS_KEY_ID": "", "YUVA_SES_SECRET_ACCESS_KEY": "", "YUVA_SES_CONFIGURATION_SET": ""}},
		{name: "all", enabled: true, prefix: "yuva-"},
		{name: "own prefix", change: map[string]string{"YUVA_SES_TENANT_PREFIX": "prod_"}, enabled: true, prefix: "prod_"},
		{name: "no secret", change: map[string]string{"YUVA_SES_SECRET_ACCESS_KEY": ""}, fails: true},
		{name: "only secret", change: map[string]string{"YUVA_SES_REGION": "", "YUVA_SES_ACCESS_KEY_ID": "", "YUVA_SES_CONFIGURATION_SET": ""}, fails: true},
		{name: "no configuration set", change: map[string]string{"YUVA_SES_CONFIGURATION_SET": ""}, fails: true},
		{name: "bad region", change: map[string]string{"YUVA_SES_REGION": "europe"}, fails: true},
		{name: "bad configuration set", change: map[string]string{"YUVA_SES_CONFIGURATION_SET": "has space"}, fails: true},
		{name: "long prefix", change: map[string]string{"YUVA_SES_TENANT_PREFIX": "abcdefghijklmnopqrstuvwxyz0123456"}, fails: true},
		{name: "bad prefix", change: map[string]string{"YUVA_SES_TENANT_PREFIX": "yuva:"}, fails: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for k, v := range full {
				if c, ok := tc.change[k]; ok {
					v = c
				}
				t.Setenv(k, v)
			}
			var c Config
			err := c.loadSES()
			if tc.fails {
				if err == nil {
					t.Fatal("no error")
				}
				if strings.Contains(err.Error(), secret) {
					t.Fatalf("the error shows the secret: %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if c.SES.Enabled() != tc.enabled || (tc.enabled && c.SES.TenantPrefix != tc.prefix) {
				t.Fatalf("got %+v", c.SES.Enabled())
			}
		})
	}
}

func TestStatusCanaryURLs(t *testing.T) {
	for _, tc := range []struct {
		env   string
		off   bool
		urls  int
		fails bool
	}{
		{env: ""},
		{env: "off", off: true},
		{env: " OFF ", off: true},
		{env: "https://a.example/ping, http://b.example/", urls: 2},
		{env: "off,https://a.example/", fails: true},
		{env: "a.example", fails: true},
	} {
		t.Setenv("YUVA_STATUS_CANARY_URLS", tc.env)
		t.Setenv("YUVA_STATUS_MIN_INTERVAL", "")
		var c Config
		err := c.loadStatusChecks()
		if (err != nil) != tc.fails || c.StatusCanariesOff != tc.off || len(c.StatusCanaryURLs) != tc.urls {
			t.Errorf("env %q: off %v, urls %v, error %v", tc.env, c.StatusCanariesOff, c.StatusCanaryURLs, err)
		}
	}
}

func TestIngressAcceptsOnlySignedHeadersByDefault(t *testing.T) {
	t.Setenv("YUVA_PUBLIC_URL", "http://localhost:8809")
	t.Setenv("YUVA_MASTER_KEY", devSecrets["YUVA_MASTER_KEY"])
	for _, tc := range []struct {
		env  string
		want bool
	}{{"", false}, {"true", true}, {"false", false}} {
		t.Setenv("YUVA_INGRESS_ACCEPT_V2", tc.env)
		c, err := Load("test")
		if err != nil {
			t.Fatal(err)
		}
		if c.IngressAcceptV1 || c.IngressAcceptV2 != tc.want {
			t.Errorf("YUVA_INGRESS_ACCEPT_V2=%q: v1 %v v2 %v", tc.env, c.IngressAcceptV1, c.IngressAcceptV2)
		}
	}
}

func TestIngressSpamHeader(t *testing.T) {
	t.Setenv("YUVA_PUBLIC_URL", "http://localhost:8809")
	t.Setenv("YUVA_MASTER_KEY", devSecrets["YUVA_MASTER_KEY"])
	for _, tc := range []struct {
		env   string
		want  Header
		fails bool
	}{
		{"", Header{}, false},
		{"X-SES-Spam-Verdict: FAIL", Header{"X-SES-Spam-Verdict", "FAIL"}, false},
		{"X-Spam-Flag:YES", Header{"X-Spam-Flag", "YES"}, false},
		{"X-Spam: a: b", Header{"X-Spam", "a: b"}, false},
		{"X-Spam-Flag", Header{}, true},
		{"X-Spam-Flag:", Header{}, true},
		{": YES", Header{}, true},
		{"X Spam: YES", Header{}, true},
		{"X-Spam: a\tb", Header{}, true},
	} {
		t.Setenv("YUVA_INGRESS_SPAM_HEADER", tc.env)
		c, err := Load("test")
		if (err != nil) != tc.fails || c.IngressSpamHeader != tc.want {
			t.Errorf("%q: %+v, %v", tc.env, c.IngressSpamHeader, err)
		}
	}
}

func TestInvitationsAreKeptByDefault(t *testing.T) {
	if !slices.Contains(lowerList(defaultAttachmentTypes), "text/calendar") {
		t.Fatal("text/calendar is not among the default attachment types")
	}
}

func TestAISwitch(t *testing.T) {
	t.Setenv("YUVA_PUBLIC_URL", "http://localhost:8809")
	t.Setenv("YUVA_MASTER_KEY", devSecrets["YUVA_MASTER_KEY"])
	for value, want := range map[string]bool{"": true, "on": true, "off": false} {
		t.Setenv("YUVA_AI", value)
		if c, err := Load("test"); err != nil || c.AI != want {
			t.Errorf("YUVA_AI=%q: %v, %v", value, c.AI, err)
		}
	}
	t.Setenv("YUVA_AI", "maybe")
	if _, err := Load("test"); err == nil {
		t.Error("YUVA_AI=maybe is accepted")
	}
}

func TestAIMaxDocuments(t *testing.T) {
	t.Setenv("YUVA_PUBLIC_URL", "http://localhost:8809")
	t.Setenv("YUVA_MASTER_KEY", devSecrets["YUVA_MASTER_KEY"])
	for _, tc := range []struct {
		value, signup string
		want          int
		fails         bool
	}{{"", "", 200, false}, {"", "open", 50, false}, {"7", "open", 7, false}, {"0", "", 0, true}, {"many", "", 0, true}} {
		t.Setenv("YUVA_AI_MAX_DOCUMENTS", tc.value)
		t.Setenv("YUVA_SIGNUP", tc.signup)
		c, err := Load("test")
		if (err != nil) != tc.fails || c.AIMaxDocuments != tc.want {
			t.Errorf("%q, sign-up %q: %d, %v", tc.value, tc.signup, c.AIMaxDocuments, err)
		}
	}
}

func TestMemberAppsAreOnByDefault(t *testing.T) {
	t.Setenv("YUVA_PUBLIC_URL", "http://localhost:8809")
	t.Setenv("YUVA_MASTER_KEY", devSecrets["YUVA_MASTER_KEY"])
	for value, want := range map[string]bool{"": true, "off": false, "on": true} {
		t.Setenv("YUVA_MEMBER_APPS", value)
		if c, err := Load("test"); err != nil || c.MemberApps != want {
			t.Errorf("YUVA_MEMBER_APPS=%q: %v, %v", value, c.MemberApps, err)
		}
	}
}

func TestPushRelay(t *testing.T) {
	t.Setenv("YUVA_PUBLIC_URL", "http://localhost:8809")
	t.Setenv("YUVA_MASTER_KEY", devSecrets["YUVA_MASTER_KEY"])
	for value, want := range map[string]string{
		"": "https://push.useyuva.com", "off": "", "https://relay.example.com/yuva/": "https://relay.example.com/yuva",
	} {
		t.Setenv("YUVA_PUSH_RELAY", value)
		if c, err := Load("test"); err != nil || c.PushRelay != want {
			t.Errorf("YUVA_PUSH_RELAY=%q: %q, %v", value, c.PushRelay, err)
		}
	}
	for _, value := range []string{"on", "http://relay.example.com", "https://10.0.0.8", "https://relay.example.com/?a=b"} {
		t.Setenv("YUVA_PUSH_RELAY", value)
		if _, err := Load("test"); err == nil {
			t.Errorf("YUVA_PUSH_RELAY=%q is accepted", value)
		}
	}
	t.Setenv("YUVA_PUSH_RELAY", "https://10.0.0.8")
	t.Setenv("YUVA_WEBHOOK_ALLOW_PRIVATE", "true")
	if c, err := Load("test"); err != nil || c.PushRelay != "https://10.0.0.8" {
		t.Errorf("a private relay where webhooks may be private: %q, %v", c.PushRelay, err)
	}
}

func TestAIStubNeedsClosedSignup(t *testing.T) {
	t.Setenv("YUVA_PUBLIC_URL", "http://localhost:8809")
	t.Setenv("YUVA_MASTER_KEY", devSecrets["YUVA_MASTER_KEY"])
	for _, tc := range []struct {
		stub, signup string
		want, fails  bool
	}{
		{"", "", false, false},
		{"", "open", false, false},
		{"false", "open", false, false},
		{"true", "", true, false},
		{"true", "invite", true, false},
		{"true", "open", true, true},
		{"maybe", "", false, true},
	} {
		t.Setenv("YUVA_AI_STUB", tc.stub)
		t.Setenv("YUVA_SIGNUP", tc.signup)
		c, err := Load("test")
		if (err != nil) != tc.fails || c.AIStub != tc.want {
			t.Errorf("stub %q, sign-up %q: %v, %v", tc.stub, tc.signup, c.AIStub, err)
		}
	}
}
