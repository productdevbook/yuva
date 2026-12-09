package api

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/productdevbook/yuva/api/internal/oas"
)

func TestSuppressionKind(t *testing.T) {
	raw, err := os.ReadFile("../email/testdata/ses_bounce.json")
	if err != nil {
		t.Fatal(err)
	}
	var ses struct {
		Bounce struct {
			BouncedRecipients []struct {
				Status         string `json:"status"`
				DiagnosticCode string `json:"diagnosticCode"`
			} `json:"bouncedRecipients"`
		} `json:"bounce"`
	}
	if err := json.Unmarshal(raw, &ses); err != nil {
		t.Fatal(err)
	}
	r := ses.Bounce.BouncedRecipients[0]
	for _, c := range []struct {
		reason, detail string
		want           oas.SuppressionKind
	}{
		{suppressBounce, strings.TrimSpace(r.Status + " " + r.DiagnosticCode), oas.MailboxMissing},
		{suppressBounce, "550 5.1.1 <gone@mail.test>: user unknown", oas.MailboxMissing},
		{suppressBounce, "550-5.1.1 The email account that you tried to reach does not exist.", oas.MailboxMissing},
		{suppressBounce, "5.1.10 550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient not found by SMTP address lookup", oas.MailboxMissing},
		{suppressBounce, "5.1.2 smtp; 550 5.1.2 Host unknown (Name server: mail.test: host not found)", oas.DomainNoMail},
		{suppressBounce, "552 5.2.2 The recipient's inbox is out of storage space.", oas.MailboxFull},
		{suppressBounce, "554 5.7.1 Service unavailable; client host [192.0.2.10] blocked", oas.Rejected},
		{suppressBounce, "5.2.1 mailbox disabled", oas.Rejected},
		{suppressBounce, "550 Requested action not taken: mailbox unavailable", oas.Other},
		{suppressBounce, "421 4.7.0 try again later", oas.Other},
		{suppressBounce, "4.4.7 delivery delayed; final answer: 550 5.1.1 user unknown", oas.MailboxMissing},
		{suppressBounce, "2.0.0 accepted by the relay, then 552 5.2.2 mailbox full", oas.MailboxFull},
		{suppressBounce, "421 4.2.2 over quota, retried until 554 5.7.1 rejected", oas.Rejected},
		{suppressBounce, "", oas.Other},
		{suppressBounce, "relay 192.0.2.10 said no", oas.Other},
		{suppressComplaint, "feedback report: abuse", oas.SpamReport},
		{suppressComplaint, "abuse", oas.SpamReport},
	} {
		if got := suppressionKind(c.reason, c.detail); got != c.want {
			t.Errorf("%s %q: %s, want %s", c.reason, c.detail, got, c.want)
		}
	}
}
