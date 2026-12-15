package email_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/productdevbook/yuva/api/internal/email"
)

func TestBorrowsBrand(t *testing.T) {
	for _, tc := range []struct {
		name, from string
		want       bool
	}{
		{"PayPal", "service@paypa1-secure.example", true},
		{"PayPal Support", "x@gmail.com", true},
		{"The PayPal Security Team", "x@mail.example.net", true},
		{"PAYPAL, Inc.", "x@example.net", true},
		{"Pay-Pal", "x@example.net", true},
		{"PayPal™", "x@example.net", true},
		{"Ｐａｙｐａｌ", "x@example.net", true},
		{"Pay​Pal", "x@example.net", true},
		{"BİNANCE", "x@example.net", true},
		{"Amazon Web Services, Inc.", "billing@aws-overdue.example", true},
		{"AWS Billing", "x@example.net", true},
		{"Apple ID Support", "x@example.net", true},
		{"MetaMask Support", "x@metamask.github.io", true},
		{"PayPal", "x@paypal.github.io", true},
		{"PayPal", "x@paypal.com.evil.example", true},
		{"PayPal", "x@notpaypal.com", true},
		{"DHL Express", "x@example.net", true},
		{"GoDaddy No-Reply", "x@example.net", true},

		{"Microsoft", "x@mail.microsoft.evil.example", true},
		{"Apple", "x@mail.microsoft", true},
		{"OVHcloud", "x@invoices.ovh", true},

		{"Microsoft", "x@mail.microsoft", false},
		{"Google", "x@x.google", false},
		{"DHL Express", "x@express.dhl", false},
		{"AWS", "x@health.aws", false},
		{"PayPal", "service@paypal.com", false},
		{"PayPal", "service@intl.paypal.com", false},
		{"PayPal", "x@paypal.com.tr", false},
		{"Amazon", "x@amazon.de", false},
		{"Amazon.com", "x@marketplace.amazon.co.uk", false},
		{"AWS Notifications", "no-reply@sns.amazonaws.com", false},
		{"AWS", "info@aws.org", false},
		{"Microsoft", "x@accountprotection.microsoft.com", false},
		{"Google", "no-reply@accounts.google.com", false},
		{"Deutsche Post", "x@deutschepost.de", false},

		{"Apple Müller", "apple@example.net", false},
		{"Stripe via Acme", "x@acme.example", false},
		{"Ali from PayPal", "ali@example.net", false},
		{"Apple via Support", "support@example.net", false},
		{"Cloudflare Status", "x@example.net", false},
		{"Microsoft Outlook", "MicrosoftExchange329e71ec@example.net", false},
		{"UPS Notification", "ups@example.net", false},
		{"The Ledger", "news@example.net", false},
		{"Wise", "x@example.net", false},
		{"Chase", "chase@example.net", false},
		{"Pineapple", "x@example.net", false},
		{"Amazonas Reisen", "x@example.net", false},
		{"Support Team", "x@example.net", false},
		{"Support", "x@example.net", false},
		{"", "x@example.net", false},
		{"PayPal", "", false},
	} {
		if got := email.BorrowsBrand(email.Address{Name: tc.name, Email: tc.from}); got != tc.want {
			t.Errorf("%q <%s>: %v, want %v", tc.name, tc.from, got, tc.want)
		}
	}
}

func TestMachineSent(t *testing.T) {
	parse := func(from, headers string) *email.Message {
		t.Helper()
		m, err := email.Parse([]byte(fmt.Sprintf("From: X <%s>\r\nTo: a@example.com\r\nSubject: s\r\n%sContent-Type: text/plain\r\n\r\nx", from, headers)))
		if err != nil {
			t.Fatal(err)
		}
		return m
	}
	for local, want := range map[string]bool{
		"noreply": true, "no-reply": true, "no_reply": true, "No-Reply": true, "billing-noreply": true, "noreply+abc": true,
		"donotreply": true, "do-not-reply": true, "do_not_reply": true, "acme.donotreply": true,
		"notification": true, "notifications": true, "team-notifications": true, "notify": true, "alert": true, "alerts": true, "site.alerts": true,
		"mailer-daemon": true, "newsletter": true, "weekly_newsletter": true, "bounce": true, "bounces+1234": true,

		"alerta": false, "alertas": false, "notifyme": false, "notificationcenter": false, "noreplying": false, "bouncer": false,
		"newsletters": false, "nora.reply": false, "reply": false, "donna": false,
		"support": false, "info": false, "billing": false, "team": false, "ada": false,
	} {
		m := parse(local+"@example.net", "")
		if got := m.MachineSent(m.From.Email, false); got != want {
			t.Errorf("%s@: %v, want %v", local, got, want)
		}
		if local != "mailer-daemon" && m.Auto {
			t.Errorf("%s@ counts as automatic for loop protection", local)
		}
	}

	m := parse("ada@example.net", "List-Unsubscribe: <https://example.net/u>\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n")
	if !m.MachineSent("ada@example.net", false) || m.Auto {
		t.Fatalf("List-Unsubscribe: machine %v, auto %v", m.MachineSent("ada@example.net", false), m.Auto)
	}
	if m.Headers["List-Unsubscribe"] != "<https://example.net/u>" || m.Headers["List-Unsubscribe-Post"] != "List-Unsubscribe=One-Click" {
		t.Fatalf("kept headers: %v", m.Headers)
	}
	if m := parse("ada@example.net", "Precedence: bulk\r\n"); !m.MachineSent("ada@example.net", false) {
		t.Fatal("bulk mail is not automatic")
	}
}

func TestMachineSentPeople(t *testing.T) {
	const unsubscribe = "List-Unsubscribe: <https://example.net/u>\r\n"
	const group = "List-Post: <mailto:team@example.net>\r\nList-Id: <team.example.net>\r\nPrecedence: list\r\n" + unsubscribe
	for _, tc := range []struct {
		about, from, headers string
		want                 bool
	}{
		{"contact form", "noreply@site.example", "Reply-To: Ada <ada@example.net>\r\n", false},
		{"contact form that stops auto-replies", "noreply@site.example", "Reply-To: ada@example.net\r\nX-Auto-Response-Suppress: All\r\n", false},
		{"contact form, Auto-Submitted: no", "noreply@site.example", "Reply-To: ada@example.net\r\nAuto-Submitted: no\r\n", false},
		{"Reply-To is the sender", "noreply@site.example", "Reply-To: NoReply@site.example\r\n", true},
		{"Reply-To is a machine", "noreply@site.example", "Reply-To: bounces+1@site.example\r\n", true},
		{"two Reply-To addresses", "noreply@site.example", "Reply-To: ada@example.net, bob@example.net\r\n", true},
		{"newsletter with a Reply-To", "newsletter@site.example", "Reply-To: shop@site.example\r\n" + unsubscribe, true},
		{"declared automatic with a Reply-To", "noreply@site.example", "Reply-To: ada@example.net\r\nAuto-Submitted: auto-generated\r\n", true},
		{"bulk with a Reply-To", "noreply@site.example", "Reply-To: ada@example.net\r\nPrecedence: bulk\r\n", true},
		{"junk with a Reply-To", "noreply@site.example", "Reply-To: ada@example.net\r\nPrecedence: junk\r\n", true},
		{"group post", "ada@example.net", group, false},
		{"notice through a group", "notifications@example.net", group, true},
		{"issue tracker with a Reply-To and List-Post", "notifications@example.net", group + "Reply-To: reply+a1@reply.example.net\r\n", true},
		{"automatic mail through a group", "ada@example.net", group + "Auto-Submitted: auto-replied\r\n", true},
		{"announcement list", "ada@example.net", "List-Id: <news.example.net>\r\nPrecedence: list\r\n", true},
	} {
		m, err := email.Parse([]byte("From: X <" + tc.from + ">\r\nTo: a@example.com\r\nSubject: s\r\n" + tc.headers + "Content-Type: text/plain\r\n\r\nx"))
		if err != nil {
			t.Fatal(err)
		}
		if got := m.MachineSent(m.From.Email, false); got != tc.want {
			t.Errorf("%s: %v, want %v", tc.about, got, tc.want)
		}
		if want := email.Automatic(m.Headers, m.From.Email); m.Auto != want {
			t.Errorf("%s: auto %v, want %v", tc.about, m.Auto, want)
		}
		if strings.Contains(tc.headers, "List-Post") && (!m.Auto || m.Headers["List-Post"] == "") {
			t.Errorf("%s: auto %v, headers %v", tc.about, m.Auto, m.Headers)
		}
	}
}

func TestHasHeader(t *testing.T) {
	m, err := email.Parse([]byte("X-Verdict: PASS\r\nX-Verdict:  Fail \r\nFrom: a@example.net\r\nContent-Type: text/plain\r\n\r\nX-Other: yes"))
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, value string
		want        bool
	}{{"x-verdict", "FAIL", true}, {"X-Verdict", "pass", true}, {"X-Verdict", "FAI", false}, {"X-Other", "yes", false}} {
		if got := m.HasHeader(tc.name, tc.value); got != tc.want {
			t.Errorf("%s: %s = %v", tc.name, tc.value, got)
		}
	}
}
