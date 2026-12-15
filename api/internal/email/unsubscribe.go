package email

import (
	"net/url"
	"regexp"
	"strings"
)

const maxUnsubscribeURL = 2048

// Unsubscribe is how a mail's List-Unsubscribe lets its reader leave. OneClick says URL also takes
// the one-click POST of RFC 8058.
type Unsubscribe struct {
	URL      string
	Mailto   string
	OneClick bool
}

var angled = regexp.MustCompile(`<([^<>]*)>`)

// ParseUnsubscribe reads List-Unsubscribe and List-Unsubscribe-Post: the first https address, else
// the first http one, and the first mailto. ok is false when there is none a reader could open.
func ParseUnsubscribe(list, post string) (out Unsubscribe, ok bool) {
	for _, m := range angled.FindAllStringSubmatch(list, -1) {
		raw := strings.Join(strings.Fields(m[1]), "")
		if len(raw) > maxUnsubscribeURL {
			continue
		}
		u, err := url.Parse(raw)
		if err != nil {
			continue
		}
		switch u.Scheme {
		case "https", "http":
			if u.Hostname() == "" || u.User != nil {
				continue
			}
			if out.URL == "" || (u.Scheme == "https" && !strings.HasPrefix(out.URL, "https:")) {
				out.URL = u.String()
				out.OneClick = u.Scheme == "https" && u.Fragment == "" && strings.EqualFold(strings.TrimSpace(post), "List-Unsubscribe=One-Click")
			}
		case "mailto":
			if out.Mailto == "" && strings.Contains(u.Opaque, "@") {
				out.Mailto = u.String()
			}
		}
	}
	return out, out.URL != "" || out.Mailto != ""
}
