package email

import (
	"strings"
	"testing"
	"time"
)

func TestParseUnsubscribe(t *testing.T) {
	const post = "List-Unsubscribe=One-Click"
	for _, c := range []struct {
		name, list, post string
		want             Unsubscribe
		ok               bool
	}{
		{"one click", "<mailto:u@example.net?subject=off>, <https://example.net/u?t=1>", post, Unsubscribe{"https://example.net/u?t=1", "mailto:u@example.net?subject=off", true}, true},
		{"folded address", "<https://example.net/u\r\n ?t=1>", " list-unsubscribe=one-click ", Unsubscribe{URL: "https://example.net/u?t=1", OneClick: true}, true},
		{"https wins over http", "<http://example.net/a>, <https://example.net/b>, <https://example.net/c>", post, Unsubscribe{URL: "https://example.net/b", OneClick: true}, true},
		{"http is never one click", "<http://example.net/a>", post, Unsubscribe{URL: "http://example.net/a"}, true},
		{"no post header", "<https://example.net/a>", "", Unsubscribe{URL: "https://example.net/a"}, true},
		{"other post header", "<https://example.net/a>", "List-Unsubscribe=Maybe", Unsubscribe{URL: "https://example.net/a"}, true},
		{"fragment", "<https://example.net/a#b>", post, Unsubscribe{URL: "https://example.net/a#b"}, true},
		{"mailto only", "<mailto:u@example.net>", post, Unsubscribe{Mailto: "mailto:u@example.net"}, true},
		{"scripts and files", "<javascript:alert(1)>, <file:///etc/passwd>, <data:text/html,x>", post, Unsubscribe{}, false},
		{"credentials", "<https://user:pw@example.net/a>", post, Unsubscribe{}, false},
		{"no host", "<https:///a>", post, Unsubscribe{}, false},
		{"no brackets", "https://example.net/a", post, Unsubscribe{}, false},
		{"too long", "<https://example.net/" + strings.Repeat("a", maxUnsubscribeURL) + ">", post, Unsubscribe{}, false},
		{"empty", "", post, Unsubscribe{}, false},
	} {
		got, ok := ParseUnsubscribe(c.list, c.post)
		if got != c.want || ok != c.ok {
			t.Errorf("%s: %+v %v, want %+v %v", c.name, got, ok, c.want, c.ok)
		}
	}
}

const invitation = `From: ada@example.net
To: me@example.com
Subject: Invitation
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary=m

--m
Content-Type: multipart/alternative; boundary=a

--a
Content-Type: text/plain

Lunch?
--a
Content-Type: text/calendar; charset=UTF-8; method=REQUEST

BEGIN:VCALENDAR
SUMMARY:Lunch
END:VCALENDAR
--a--
ATTACHED--m--
`

func TestInvitationIsOneFile(t *testing.T) {
	attached := func(body string) string {
		return "--m\nContent-Type: application/ics; name=\"invite.ics\"\nContent-Disposition: attachment; filename=\"invite.ics\"\n\n" + body + "\n"
	}
	for _, c := range []struct {
		name, attached string
		want           []string
	}{
		{"in the body only", "", []string{""}},
		{"in the body and attached", attached("BEGIN:VCALENDAR\nSUMMARY:Lunch\nEND:VCALENDAR"), []string{"invite.ics"}},
		{"attached another one", attached("BEGIN:VCALENDAR\nSUMMARY:Dinner\nEND:VCALENDAR"), []string{"invite.ics", ""}},
	} {
		m, err := Parse([]byte(strings.ReplaceAll(strings.Replace(invitation, "ATTACHED", c.attached, 1), "\n", "\r\n")))
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, a := range m.Attachments {
			got = append(got, a.Filename)
		}
		if strings.Join(got, "|") != strings.Join(c.want, "|") || len(got) != len(c.want) {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
}

func TestManyNamelessInvitationsParseFast(t *testing.T) {
	head := "From: ada@example.net\r\nTo: me@example.com\r\nSubject: x\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=m\r\n\r\n" +
		"--m\r\nContent-Type: text/calendar; name=\"big.ics\"\r\nContent-Disposition: attachment; filename=\"big.ics\"\r\n\r\n" + strings.Repeat("DESCRIPTION:x\r\n", 19<<20/15) + "\r\n"
	parse := func(raw string) (int, time.Duration) {
		started := time.Now()
		m, err := Parse([]byte(raw))
		if err != nil {
			t.Fatal(err)
		}
		return len(m.Attachments), time.Since(started)
	}
	_, alone := parse(head + "--m--\r\n")
	n, many := parse(head + strings.Repeat("--m\r\nContent-Type: text/calendar\r\n\r\nBEGIN:VCALENDAR\r\n", 900) + "--m--\r\n")
	if n != 901 {
		t.Fatalf("%d attachments", n)
	}
	if many > 3*alone+3*time.Second {
		t.Fatalf("%s with 900 nameless calendar parts, %s without", many, alone)
	}
	t.Logf("%s with 900 nameless calendar parts, %s without", many, alone)
}
