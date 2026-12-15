package api_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/productdevbook/yuva/api/internal/email"
)

func (h *harness) relayAs(id string) {
	h.smtp.mu.Lock()
	defer h.smtp.mu.Unlock()
	h.smtp.relay = id
}

func relayID(n int) string {
	return fmt.Sprintf("010201a12ec87f14-7c03a3b2-526f-4620-bf54-%s%03d@eu-west-1.amazonses.com", unique("r"), n)
}

func (et emailTeam) post(h *harness, conv, body string, extra map[string]any) string {
	h.t.Helper()
	in := map[string]any{"kind": "message", "body": body}
	for k, v := range extra {
		in[k] = v
	}
	return et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", in).str("id")
}

// answer posts a reply, sends it and returns the parts that went out.
func (et emailTeam) answer(t *testing.T, h *harness, conv, body string, extra map[string]any) (text, html string) {
	t.Helper()
	before := h.smtp.count()
	h.sendQueued(t, et.ws, et.post(h, conv, body, extra))
	if h.smtp.count() != before+1 {
		t.Fatalf("%q was not sent", body)
	}
	return h.sentParts(t)
}

func wantQuotes(t *testing.T, text, html string, quoted, left []string) {
	t.Helper()
	for _, q := range quoted {
		if !strings.Contains(text, "> "+q) || !strings.Contains(html, q) {
			t.Fatalf("%q is not quoted:\n%s\n%s", q, text, html)
		}
	}
	for _, q := range left {
		if strings.Contains(text, q) || strings.Contains(html, q) {
			t.Fatalf("%q must not be in the mail:\n%s", q, text)
		}
	}
}

func TestRepliesNameTheRelaysIDs(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	first := newMessageID()
	conv := h.ingest(et.address, buildMail(mailOpts{from: "ids@example.net", to: et.address, subject: "Invoice", messageID: first, body: "Where is it?"}), nil).str("conversation_id")
	a, b, c := et.post(h, conv, "One.", nil), et.post(h, conv, "Two.", nil), et.post(h, conv, "Three.", nil)
	relayA, relayB := relayID(1), relayID(2)

	thread := func(id, parent string, refs []string) {
		t.Helper()
		_, parsed := h.smtp.last(t)
		if got := email.ParseIDList(parsed.Header.Get("References")); parsed.Header.Get("In-Reply-To") != "<"+parent+">" || !slices.Equal(got, refs) {
			t.Fatalf("sent In-Reply-To %q References %v, want %s %v", parsed.Header.Get("In-Reply-To"), got, parent, refs)
		}
		d := et.owner.expect(http.StatusOK, "GET", "/v1/messages/"+id+"/email", nil)
		if d.str("in_reply_to") != parent || !slices.Equal(strs(d.body["references"]), refs) {
			t.Fatalf("stored thread differs from the sent one: %s", d.raw)
		}
	}
	h.relayAs(relayA)
	h.sendQueued(t, et.ws, a)
	thread(a, first, []string{first})
	h.relayAs(relayB)
	h.sendQueued(t, et.ws, b)
	thread(b, relayA, []string{first, relayA})
	h.relayAs("")
	h.sendQueued(t, et.ws, c)
	thread(c, relayB, []string{first, relayA, relayB})

	kept := lastOf(messages(et.owner, conv), "message")["email"].(map[string]any)["message_id"].(string)
	d := et.post(h, conv, "Four.", nil)
	h.sendQueued(t, et.ws, d)
	thread(d, kept, []string{first, relayA, relayB, kept})
}

func TestRelayIDAsParentIsStillSharedWithCopies(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := h.ingest(et.address, buildMail(mailOpts{from: "bounce-me@example.net", to: et.address, subject: "Invoice", messageID: newMessageID(), body: "Hi"}), nil).str("conversation_id")
	relay := relayID(1)
	h.relayAs(relay)
	et.answer(t, h, conv, "Only for you.", nil)
	h.relayAs(relayID(2))
	et.answer(t, h, conv, "With a copy.", map[string]any{"cc": []string{"copy@example.org"}})
	h.ingest(et.address, dsnMail(et.address, relay, "bounce-me@example.net", "5.1.1"), nil)
	if n := h.count("SELECT count(*) FROM email_suppressions WHERE workspace_id = $1", et.ws); n != 0 {
		t.Fatal("a report naming an id that a copied recipient was given counted")
	}
}

func TestReplyQuotesEarlierMail(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := h.ingest(et.address, buildMail(mailOpts{from: "quote@example.net", to: et.address, subject: "Invoice", messageID: newMessageID(), body: "Where is <b>my</b> invoice?\n\nAda"}), nil).str("conversation_id")
	at := h.clock.Now().UTC().Format("Mon, 2 Jan 2006 at 15:04") + " UTC"
	et.owner.expect(http.StatusCreated, "POST", "/v1/conversations/"+conv+"/messages", map[string]any{"kind": "note", "body": "internal remark"})

	text, html := et.answer(t, h, conv, "Here it is.", nil)
	fromCustomer := "On " + at + ", Customer <quote@example.net> wrote:\n> Where is <b>my</b> invoice?\n>\n> Ada"
	if got := strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n")); got != "Here it is.\n\n"+fromCustomer {
		t.Fatalf("text part:\n%s", got)
	}
	if !strings.Contains(html, "&lt;b&gt;my&lt;/b&gt;") || strings.Count(html, `<div class="gmail_quote">`) != 1 || strings.Count(html, `<blockquote class="gmail_quote"`) != 1 ||
		!strings.Contains(html, `class="gmail_attr">On `+at+`, Customer &lt;quote@example.net&gt; wrote:</div>`) {
		t.Fatalf("html part:\n%s", html)
	}

	text, html = et.answer(t, h, conv, "Own markup.", map[string]any{"html": "<p>Own markup.</p>"})
	text = strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n"))
	if text != "Own markup.\n\nOn "+at+", Acme Support <"+et.address+"> wrote:\n> Here it is.\n\n"+fromCustomer {
		t.Fatalf("second text part:\n%s", text)
	}
	if strings.Index(html, "<p>Own markup.</p>") != 0 || strings.Count(html, `<blockquote class="gmail_quote"`) != 2 {
		t.Fatalf("second html part:\n%s", html)
	}
	wantQuotes(t, text, html, nil, []string{"internal remark"})

	_, parsed := h.smtp.last(t)
	ourID := parsed.Header.Get("Message-ID")
	quoted := "> " + strings.ReplaceAll(text, "\n", "\n> ")
	intro := "On Tue, 6 Oct 2026 at 16:02, Acme Support <" + et.address + ">\nwrote:"
	gmail := `<div class="gmail_quote gmail_quote_container"><div dir="ltr" class="gmail_attr">On Tue wrote:</div><blockquote class="gmail_quote">` + html + `</blockquote></div>`
	for name, c := range map[string]struct{ text, html string }{
		"top":    {"New words.\n\n" + intro + "\n" + quoted, `<div dir="ltr">New words.</div><br>` + gmail},
		"bottom": {intro + "\n\n" + quoted + "\n\nNew words.", gmail + `<div dir="ltr">New words.</div>`},
	} {
		raw := fmt.Sprintf("From: Customer <quote@example.net>\r\nTo: %s\r\nSubject: Re: Invoice\r\nMessage-ID: <%s>\r\nIn-Reply-To: %s\r\nMIME-Version: 1.0\r\n"+
			"Content-Type: multipart/alternative; boundary=b1\r\n\r\n--b1\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n%s\r\n--b1\r\nContent-Type: text/html; charset=utf-8\r\n\r\n%s\r\n--b1--\r\n",
			et.address, newMessageID(), ourID, strings.ReplaceAll(c.text, "\n", "\r\n"), c.html)
		if r := h.ingest(et.address, []byte(raw), nil); r.str("conversation_id") != conv {
			t.Fatalf("%s reply threaded elsewhere: %v", name, r.body)
		}
		m := lastOf(messages(et.owner, conv), "message")
		if m["body"] != "New words." || !strings.Contains(m["html"].(string), "New words.") || strings.Contains(m["html"].(string), "invoice") || strings.Contains(m["html"].(string), "wrote:") {
			t.Fatalf("%s reply keeps our quote: %v", name, m)
		}
	}
}

func TestQuotedHistoryIsBounded(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := h.ingest(et.address, buildMail(mailOpts{from: "long@example.net", to: et.address, subject: "Long", messageID: newMessageID(), body: "entry-00"}), nil).str("conversation_id")
	var text, html string
	for i := 1; i <= 11; i++ {
		text, html = et.answer(t, h, conv, fmt.Sprintf("entry-%02d", i), nil)
	}
	wantQuotes(t, text, html, []string{"entry-10", "entry-01"}, []string{"entry-00"})
	if strings.Index(text, "> entry-10") > strings.Index(text, "> entry-09") {
		t.Fatalf("not newest first:\n%s", text)
	}

	et.answer(t, h, conv, strings.Repeat("ğ", 25<<10), nil)
	text, html = et.answer(t, h, conv, "after a long one", nil)
	if !strings.Contains(text, "[…]") || strings.Contains(text, "entry-11") || strings.Contains(text, "�") || len(text) > 31<<10 || len(text) < 29<<10 || !strings.Contains(html, "[…]") {
		t.Fatalf("the newest mail is not cut to the limit: %d bytes", len(text))
	}
	text, html = et.answer(t, h, conv, "and then", nil)
	wantQuotes(t, text, html, []string{"after a long one"}, []string{"ğ", "entry-11"})
}

func TestQuotesOnlyWhatEveryRecipientSaw(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("aside") + ".example.org"
	cust, partner := "cust@"+d, "partner@"+d
	pass := dmarcPass(d)
	in := func(from, conv, body string, cc ...string) string {
		t.Helper()
		headers := map[string]string{"Authentication-Results": pass}
		if len(cc) > 0 {
			headers["Cc"] = strings.Join(cc, ", ")
		}
		if conv != "" {
			id := lastOf(messages(et.owner, conv), "message")["email"].(map[string]any)["message_id"].(string)
			headers["In-Reply-To"] = "<" + id + ">"
		}
		r := h.ingest(et.address, buildMail(mailOpts{from: from, to: et.address, subject: "Offer", messageID: newMessageID(), body: body, headers: headers}), nil)
		if conv != "" && r.str("conversation_id") != conv {
			t.Fatalf("%q opened another conversation: %v", body, r.body)
		}
		return r.str("conversation_id")
	}
	conv := in(cust, "", "open words", strings.ToUpper(partner))
	in(cust, conv, "between us only")
	in(partner, conv, "partner aside")

	text, html := et.answer(t, h, conv, "Reply to all.", nil)
	sent, _ := h.smtp.last(t)
	if !slices.Contains(sent.to, partner) || !slices.Contains(sent.to, cust) {
		t.Fatalf("recipients %v", sent.to)
	}
	wantQuotes(t, text, html, []string{"open words"}, []string{"between us only", "partner aside"})

	text, html = et.answer(t, h, conv, "Just you.", map[string]any{"cc": []string{}})
	wantQuotes(t, text, html, []string{"Reply to all.", "between us only", "open words"}, []string{"partner aside"})

	added := "added@" + d
	text, html = et.answer(t, h, conv, "Adding a colleague.", map[string]any{"cc": []string{added}})
	wantQuotes(t, text, html, []string{"Just you.", "Reply to all.", "between us only", "open words"}, []string{"partner aside"})
	text, html = et.answer(t, h, conv, "Once more.", map[string]any{"cc": []string{added}})
	wantQuotes(t, text, html, []string{"Adding a colleague."}, []string{"Just you.", "Reply to all.", "between us only", "open words"})

	if _, err := h.st.Pool.Exec(t.Context(), "INSERT INTO contact_emails (workspace_id, contact_id, email, position) SELECT $1, contact_id, $3, 9 FROM conversations WHERE workspace_id = $1 AND id = $2", et.ws, conv, "other-"+cust); err != nil {
		t.Fatal(err)
	}
	in("other-"+cust, conv, "from my other address")
	text, html = et.answer(t, h, conv, "To your other address.", map[string]any{"cc": []string{}})
	if sent, _ = h.smtp.last(t); !slices.Equal(sent.to, []string{"other-" + cust}) {
		t.Fatalf("recipients %v", sent.to)
	}
	wantQuotes(t, text, html, []string{"from my other address", "between us only", "open words"}, []string{"partner aside"})
}

func TestHiddenRecipientsLimitQuotes(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := h.ingest(et.address, buildMail(mailOpts{from: "bcc@example.net", to: et.address, subject: "Offer", messageID: newMessageID(), body: "first words"}), nil).str("conversation_id")
	hidden := map[string]any{"bcc": []string{"hidden@example.org"}}
	text, html := et.answer(t, h, conv, "With a hidden copy.", hidden)
	wantQuotes(t, text, html, []string{"first words"}, nil)
	text, html = et.answer(t, h, conv, "Hidden again.", hidden)
	wantQuotes(t, text, html, []string{"With a hidden copy."}, []string{"first words"})
	text, html = et.answer(t, h, conv, "Nobody hidden.", nil)
	wantQuotes(t, text, html, []string{"Hidden again.", "With a hidden copy.", "first words"}, nil)
	for _, m := range h.smtp.sent {
		if strings.Contains(string(m.raw), "hidden@") {
			t.Fatalf("the Bcc address is in a sent mail:\n%s", m.raw)
		}
	}
}

func TestMailThatIsNotQuoted(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, true)
	domain := unique("auto") + ".example.org"
	conv := h.ingest(et.address, buildMail(mailOpts{from: "a@" + domain, to: et.address, subject: "Hello", messageID: newMessageID(), body: "my question",
		headers: map[string]string{"Authentication-Results": dmarcPass(domain)}}), nil).str("conversation_id")
	greeting := lastOf(messages(et.owner, conv), "message")
	if greeting["author"].(map[string]any)["type"] != "system" || greeting["body"] != "Thanks, we got your message." {
		t.Fatalf("no greeting: %v", greeting)
	}
	h.sendQueued(t, et.ws, greeting["id"].(string))
	text, html := h.sentParts(t)
	wantQuotes(t, text, html, nil, []string{"my question"})

	secret := et.post(h, conv, "the password is hunter2", nil)
	h.sendQueued(t, et.ws, secret)
	et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+secret+"/redact", nil)
	et.post(h, conv, "still waiting to go", nil)
	text, html = et.answer(t, h, conv, "An answer.", nil)
	wantQuotes(t, text, html, []string{"my question"}, []string{"Thanks, we got your message.", "hunter2", "still waiting to go", "wrote:\n>\n"})

	forged := h.ingest(et.address, buildMail(mailOpts{from: "b@" + domain, to: et.address, subject: "Hello", messageID: newMessageID(), body: "forged words",
		headers: map[string]string{"Authentication-Results": testAuthservID + "; dmarc=fail header.from=" + domain}}), nil).str("conversation_id")
	text, html = et.answer(t, h, forged, "To whoever it was.", nil)
	wantQuotes(t, text, html, nil, []string{"forged words", "gmail_quote"})

	design := offeredDesign(t, et.owner, "Branded", et.inbox)
	text, html = et.answer(t, h, conv, "In a design.", map[string]any{"design_id": design})
	wantQuotes(t, text, html, nil, []string{"my question", "An answer.", "gmail_quote"})
}

func TestReplacedContactAddressIsNotJustAdded(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("moved") + ".example.org"
	cust, partner, fresh := "cust@"+d, "partner@"+d, "fresh@"+d
	pass := map[string]string{"Authentication-Results": dmarcPass(d), "Cc": partner}
	conv := h.ingest(et.address, buildMail(mailOpts{from: cust, to: et.address, subject: "Offer", messageID: newMessageID(), body: "open words", headers: pass}), nil).str("conversation_id")
	id := lastOf(messages(et.owner, conv), "message")["email"].(map[string]any)["message_id"].(string)
	aside := h.ingest(et.address, buildMail(mailOpts{from: partner, to: et.address, subject: "Re: Offer", messageID: newMessageID(), body: "partner aside",
		headers: map[string]string{"Authentication-Results": dmarcPass(d), "In-Reply-To": "<" + id + ">"}}), nil)
	if aside.str("conversation_id") != conv {
		t.Fatalf("the aside opened another conversation: %v", aside.body)
	}
	contact := et.owner.expect(http.StatusOK, "GET", "/v1/conversations/"+conv, nil).str("contact_id")
	et.owner.expect(http.StatusOK, "PATCH", "/v1/contacts/"+contact, map[string]any{"emails": []string{fresh}})

	text, html := et.answer(t, h, conv, "To the new address.", map[string]any{"cc": []string{}})
	if sent, _ := h.smtp.last(t); !slices.Equal(sent.to, []string{fresh}) {
		t.Fatalf("recipients %v", sent.to)
	}
	wantQuotes(t, text, html, nil, []string{"partner aside"})
	text, html = et.answer(t, h, conv, "Once more.", map[string]any{"cc": []string{}})
	wantQuotes(t, text, html, []string{"To the new address."}, []string{"partner aside"})
}

func TestCopiedContactIsOnePersonUnderEveryAddress(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("alias") + ".example.org"
	cust, work, home := "cust@"+d, "work@"+d, "home@"+d
	et.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"emails": []string{work, home}})
	conv := h.ingest(et.address, buildMail(mailOpts{from: cust, to: et.address, subject: "Offer", messageID: newMessageID(), body: "between us only"}), nil).str("conversation_id")
	et.answer(t, h, conv, "Copied to work.", map[string]any{"cc": []string{work}})
	text, html := et.answer(t, h, conv, "Copied home.", map[string]any{"cc": []string{strings.ToUpper(home)}})
	wantQuotes(t, text, html, []string{"Copied to work."}, []string{"between us only"})
}

func TestNobodyIsNewOnceACopyWasDeleted(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	d := unique("scrub") + ".example.org"
	cust, col := "cust@"+d, "col@"+d
	conv := h.ingest(et.address, buildMail(mailOpts{from: cust, to: et.address, subject: "Offer", messageID: newMessageID(), body: "between us only"}), nil).str("conversation_id")
	contact := et.owner.expect(http.StatusCreated, "POST", "/v1/contacts", map[string]any{"emails": []string{col}}).str("id")
	et.answer(t, h, conv, "With a colleague.", map[string]any{"cc": []string{col}})
	et.owner.expect(http.StatusNoContent, "DELETE", "/v1/contacts/"+contact, nil)

	text, html := et.answer(t, h, conv, "Colleague again.", map[string]any{"cc": []string{col}})
	wantQuotes(t, text, html, nil, []string{"between us only", "With a colleague."})
	text, html = et.answer(t, h, conv, "Just you.", map[string]any{"cc": []string{}})
	wantQuotes(t, text, html, []string{"Colleague again.", "With a colleague.", "between us only"}, nil)
	text, html = et.answer(t, h, conv, "Colleague, third.", map[string]any{"cc": []string{col}})
	wantQuotes(t, text, html, []string{"Colleague again."}, []string{"Just you.", "With a colleague.", "between us only"})
}

func TestQuoteNamesTheMemberOnlyOnTheirOwnAddress(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	et.owner.expect(http.StatusOK, "PATCH", "/v1/me", map[string]any{"name": "Grace Private"})
	conv := h.ingest(et.address, buildMail(mailOpts{from: "named@example.net", to: et.address, subject: "Hi", messageID: newMessageID(), body: "hello"}), nil).str("conversation_id")
	et.answer(t, h, conv, "From support.", nil)
	et.owner.expect(http.StatusOK, "PATCH", "/v1/inboxes/"+et.inbox, map[string]any{"purpose": "mail"})
	text, html := et.answer(t, h, conv, "Now a mailbox.", nil)
	wantQuotes(t, text, html, []string{"From support."}, []string{"Grace"})
	if !strings.Contains(text, " UTC, Acme Support <"+et.address+"> wrote:") {
		t.Fatalf("the channel's name is missing:\n%s", text)
	}

	mine := unique("grace") + "@example.com"
	verifiedAddress(t, h, et.owner, mine)
	setDeliverability(t, h, et.ws, et.channel, "received", checkResult("example.com", true, "pass"))
	et.answer(t, h, conv, "From myself.", map[string]any{"from_address": mine})
	text, _ = et.answer(t, h, conv, "Last.", nil)
	if !strings.Contains(text, " UTC, Grace Private <"+mine+"> wrote:\n> From myself.") || strings.Count(text, "Grace") != 1 {
		t.Fatalf("names:\n%s", text)
	}
}

func TestRedactDropsCopiesOurRepliesCarried(t *testing.T) {
	t.Parallel()
	for _, relay := range []string{"", relayID(1)} {
		h := newHarness(t)
		et := newEmailTeam(t, h, false)
		secretIn, secretOut := "zq"+unique("in"), "zq"+unique("out")
		in := h.ingest(et.address, buildMail(mailOpts{from: "copies@example.net", to: et.address, subject: "Login", messageID: newMessageID(), body: "My password is " + secretIn}), nil)
		conv := in.str("conversation_id")
		out := et.post(h, conv, "Yours is now "+secretOut, nil)
		h.sendQueued(t, et.ws, out)
		h.relayAs(relay)
		text, html := et.answer(t, h, conv, "Please change it.", nil)
		wantQuotes(t, text, html, []string{"My password is " + secretIn, "Yours is now " + secretOut}, nil)
		last := relay
		if last == "" {
			_, parsed := h.smtp.last(t)
			last = email.NormalizeID(parsed.Header.Get("Message-ID"))
		}
		quoted := "> " + strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\n", "\n> ")
		answer := func(body, parent string) string {
			t.Helper()
			r := h.ingest(et.address, buildMail(mailOpts{from: "copies@example.net", to: et.address, subject: "Re: Login", messageID: newMessageID(), body: body,
				headers: map[string]string{"In-Reply-To": "<" + parent + ">"}}), nil)
			if r.str("conversation_id") != conv {
				t.Fatalf("threaded elsewhere: %v", r.body)
			}
			return r.str("message_id")
		}
		copied := answer("Done.\n\nOn Mon, 14 Dec 2026, Acme Support <"+et.address+"> wrote:\n"+quoted, last)
		clean := answer("Thanks again.\n\nOn Mon, 14 Dec 2026, Acme Support <"+et.address+"> wrote:\n> Please change it.", last)

		et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+in.str("message_id")+"/redact", nil)
		if l := h.leaks(et.ws, secretIn); len(l) != 0 {
			t.Fatalf("the received text is left in %v", l)
		}
		et.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/messages/"+copied+"/raw", nil)
		et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+out+"/redact", nil)
		if l := h.leaks(et.ws, secretOut); len(l) != 0 {
			t.Fatalf("the sent text is left in %v", l)
		}
		if m := messageByID(et.owner, conv, copied); m["body"] != "Done." {
			t.Fatalf("the answer lost its own words: %v", m)
		}
		et.owner.expect(http.StatusOK, "GET", "/v1/messages/"+clean+"/raw", nil)
	}
}

func TestRedactFindsAnswersByRelayID(t *testing.T) {
	t.Parallel()
	h := newHarness(t)
	et := newEmailTeam(t, h, false)
	conv := h.ingest(et.address, buildMail(mailOpts{from: "redact@example.net", to: et.address, subject: "Login", messageID: newMessageID(), body: "Please reset it."}), nil).str("conversation_id")
	secret := "zq" + unique("relay")
	relay := relayID(1)
	h.relayAs(relay)
	sent := et.post(h, conv, "Your password is "+secret, nil)
	h.sendQueued(t, et.ws, sent)
	quoting := h.ingest(et.address, buildMail(mailOpts{from: "redact@example.net", to: et.address, subject: "Re: Login", messageID: newMessageID(),
		body:    "Thanks.\n\nOn Monday Acme Support wrote:\n> Your password is " + secret + "\n",
		headers: map[string]string{"In-Reply-To": "<" + relay + ">"}}), nil)
	if quoting.str("conversation_id") != conv {
		t.Fatalf("threaded elsewhere: %v", quoting.body)
	}
	et.owner.expect(http.StatusOK, "POST", "/v1/messages/"+sent+"/redact", nil)
	if l := h.leaks(et.ws, secret); len(l) != 0 {
		t.Fatalf("text left in %v", l)
	}
	et.owner.expectProblem(http.StatusNotFound, "not_found", "GET", "/v1/messages/"+quoting.str("message_id")+"/raw", nil)
}
