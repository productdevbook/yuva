package email_test

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"strings"
	"testing"

	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/webhook"
)

type fixedResolver []netip.Addr

func (r fixedResolver) LookupNetIP(context.Context, string, string) ([]netip.Addr, error) {
	return r, nil
}

func TestSMTPSenderRefusesPrivateAddresses(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	accepted := make(chan struct{}, 4)
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			accepted <- struct{}{}
			c.Close()
		}
	}()
	port := ln.Addr().(*net.TCPAddr).Port
	send := func(s email.SMTPSender, host string) error {
		return s.Send(context.Background(), email.SMTPConfig{Host: host, Port: port, TLS: "none"}, "a@example.com", []string{"b@example.com"}, []byte("x"))
	}
	for name, tc := range map[string]struct {
		sender email.SMTPSender
		host   string
	}{
		"loopback literal":       {email.SMTPSender{}, "127.0.0.1"},
		"name resolving private": {email.SMTPSender{Resolver: fixedResolver{netip.MustParseAddr("10.1.2.3")}}, "smtp.example.com"},
		"metadata even allowed":  {email.SMTPSender{AllowPrivate: true}, "169.254.169.254"},
	} {
		err := send(tc.sender, tc.host)
		if !errors.Is(err, webhook.ErrRefusedAddress) || !email.IsPermanent(err) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if len(accepted) != 0 {
		t.Fatal("a refused address was dialled")
	}
	err = send(email.SMTPSender{AllowPrivate: true, Resolver: fixedResolver{netip.MustParseAddr("127.0.0.1")}}, "mailpit")
	if errors.Is(err, webhook.ErrRefusedAddress) {
		t.Fatalf("allowed private address refused: %v", err)
	}
	if len(accepted) != 1 {
		t.Fatalf("allowed private address not dialled: %v", err)
	}
}

// scriptedSMTP answers each command with answers[verb], or accepts it.
func scriptedSMTP(t *testing.T, answers map[string]string) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			go func() {
				defer c.Close()
				fmt.Fprint(c, "220 test\r\n")
				in, body := bufio.NewScanner(c), false
				for in.Scan() {
					line, verb := in.Text(), ""
					if body {
						if line != "." {
							continue
						}
						verb, body = ".", false
					} else {
						verb, _, _ = strings.Cut(strings.ToUpper(line), " ")
					}
					answer := answers[verb]
					switch {
					case answer != "":
					case verb == "EHLO":
						answer = "250-test\r\n250 AUTH PLAIN"
					case verb == "DATA":
						answer, body = "354 go on", true
					case verb == "AUTH":
						answer = "235 ok"
					default:
						answer = "250 ok"
					}
					fmt.Fprint(c, answer+"\r\n")
				}
			}()
		}
	}()
	return ln.Addr().(*net.TCPAddr).Port
}

func TestSMTPFailuresOfTheAccount(t *testing.T) {
	for name, tc := range map[string]struct {
		answers map[string]string
		tls     string
		account bool
	}{
		"sign-in refused":              {map[string]string{"AUTH": "535 5.7.8 bad credentials"}, "none", true},
		"sign-in not possible now":     {map[string]string{"AUTH": "454 4.7.0 try later"}, "none", true},
		"no STARTTLS":                  {map[string]string{"STARTTLS": "502 not here"}, "starttls", true},
		"no TLS":                       {nil, "tls", true},
		"sender refused":               {map[string]string{"MAIL": "553 5.7.1 not yours"}, "none", true},
		"Postfix refuses the sender":   {map[string]string{"RCPT": "553 5.7.1 <a@example.com>: Sender address rejected: not owned by user"}, "none", true},
		"sign-in asked for":            {map[string]string{"RCPT": "530 5.7.0 Authentication required"}, "none", true},
		"Amazon SES sender unverified": {map[string]string{".": "554 Message rejected: Email address is not verified. The following identities failed the check in region EU-WEST-1: A@example.com"}, "none", true},
		"Amazon SES sandbox recipient": {map[string]string{".": "554 Message rejected: Email address is not verified. The following identities failed the check in region EU-WEST-1: b@example.com"}, "none", false},
		"Amazon SES longer recipient":  {map[string]string{".": "554 Message rejected: Email address is not verified. The following identities failed the check in region EU-WEST-1: ba@example.com, a@example.com.tr"}, "none", false},
		"Amazon SES both unverified":   {map[string]string{".": "554 Message rejected: Email address is not verified. The following identities failed the check in region EU-WEST-1: ba@example.com, Acme <a@example.com>"}, "none", true},
		"Exchange send as denied":      {map[string]string{".": "554 5.2.252 SendAsDenied; user@example.com not allowed to send as a@example.com"}, "none", true},
		"Exchange store driver":        {map[string]string{".": "554 5.2.0 STOREDRV.Submission.Exception:SendAsDeniedException.MapiExceptionSendAsDenied; Failed to process message"}, "none", true},
		"Exchange has no permission":   {map[string]string{".": "550 5.7.60 SMTP; Client does not have permissions to send as this sender"}, "none", true},
		"recipient refused":            {map[string]string{"RCPT": "550 5.1.1 no such user"}, "none", false},
		"recipient greylisted":         {map[string]string{"RCPT": "451 4.7.1 try later"}, "none", false},
		"message refused":              {map[string]string{".": "554 5.7.1 looks like spam"}, "none", false},
	} {
		cfg := email.SMTPConfig{Host: "127.0.0.1", Port: scriptedSMTP(t, tc.answers), Username: "u", Password: "p", TLS: tc.tls}
		err := email.SMTPSender{AllowPrivate: true}.Send(context.Background(), cfg, "a@example.com", []string{"b@example.com"}, []byte("x\r\n"))
		if err == nil || email.IsAccountError(err) != tc.account {
			t.Errorf("%s: account error %v for %v", name, !tc.account, err)
		}
		code, _, ok := email.Reply(err)
		if ok && email.IsPermanent(err) != (code >= 500) {
			t.Errorf("%s: permanent %v for %v", name, email.IsPermanent(err), err)
		}
	}
	cfg := email.SMTPConfig{Host: "127.0.0.1", Port: 1, TLS: "none"}
	if err := (email.SMTPSender{AllowPrivate: true}).Send(context.Background(), cfg, "a@example.com", []string{"b@example.com"}, nil); !email.IsAccountError(err) {
		t.Errorf("no connection: %v", err)
	}
}
