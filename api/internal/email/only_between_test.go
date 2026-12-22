package email_test

import (
	"strings"
	"testing"

	"github.com/productdevbook/yuva/api/internal/email"
)

func TestOnlyBetween(t *testing.T) {
	const from, us = "success@simulator.amazonses.com", "support@example.com"
	for name, tc := range map[string]struct {
		headers string
		want    bool
	}{
		"to us":              {"To: Support <Support@Example.com>", true},
		"and the sender":     {"To: support@example.com\r\nCc: success@simulator.amazonses.com\r\nReply-To: success@simulator.amazonses.com", true},
		"nobody named":       {"Subject: x", false},
		"another in To":      {"To: support@example.com, bounce@simulator.amazonses.com", false},
		"another in Cc":      {"To: support@example.com\r\nCc: bounce@simulator.amazonses.com", false},
		"in the second Cc":   {"To: support@example.com\r\nCc: support@example.com\r\nCc: bounce@simulator.amazonses.com", false},
		"in the second To":   {"To: support@example.com\r\nTo: bounce@simulator.amazonses.com", false},
		"in Bcc":             {"To: support@example.com\r\nBcc: bounce@simulator.amazonses.com", false},
		"an unreadable Cc":   {"To: support@example.com\r\nCc: <<bounce", false},
		"us in Cc only":      {"To: success@simulator.amazonses.com\r\nCc: support@example.com", true},
		"answered elsewhere": {"To: support@example.com\r\nReply-To: bounce@simulator.amazonses.com", false},
		"answered at us":     {"To: support@example.com\r\nReply-To: support@example.com", false},
		"a list":             {"To: support@example.com\r\nList-Post: <mailto:list@example.net>", false},
		"a List header":      {"To: support@example.com\r\nLIST-Unsubscribe-Post: List-Unsubscribe=One-Click", false},
		"an unknown List":    {"To: support@example.com\r\nList-Whatever: x", false},
	} {
		m, err := email.Parse([]byte("From: " + from + "\r\n" + tc.headers + "\r\nMessage-ID: <1@example.net>\r\n\r\nHi"))
		if err != nil {
			t.Fatal(err)
		}
		if got := m.OnlyBetween(from, func(addr string) bool { return strings.EqualFold(addr, us) }); got != tc.want {
			t.Errorf("%s: %t", name, got)
		}
	}
}
