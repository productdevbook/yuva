package api

import (
	"html"
	"regexp"
	"slices"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/net/publicsuffix"

	"github.com/productdevbook/yuva/api/internal/ai"
)

const (
	aiMaskedMail = "[e-mail]"
	aiMaskedCard = "[card number]"
	aiMaskedIBAN = "[IBAN]"
)

var (
	aiMailAddress = regexp.MustCompile(`(?i)[\p{L}\p{N}._%+'\-]+(?:@|%40)[\p{L}\p{N}\-]+(?:\.[\p{L}\p{N}\-]+)+`)
	aiIBANHead    = regexp.MustCompile(`(?i)^[A-Z]{2}\p{Nd}{2}`)
	aiDigitRun    = regexp.MustCompile(`\p{Nd}(?:[\s\x{00A0}\x{202F}\-–.]{0,3}\p{Nd})+`)

	aiMdImage  = regexp.MustCompile(`!\[[^\]]*\]\([^)]*\)`)
	aiMdLink   = regexp.MustCompile(`\[([^\]]*)\]\(\s*<?([^)\s>]*)>?[^)]*\)`)
	aiAutolink = regexp.MustCompile(`(?i)<((?:[a-z][a-z0-9+.\-]*://|mailto:)[^\s<>]+|[^\s<>@]+@[^\s<>@]+)>`)
	aiHTMLCode = regexp.MustCompile(`(?is)<script\b[^>]*>.*?</script\s*>|<style\b[^>]*>.*?</style\s*>|<!--.*?-->|<!doctype\b[^>]*>`)
	// aiHTMLTag has the names of HTML, so "<your-name>" and "a<b" stay.
	aiHTMLTag = regexp.MustCompile(`(?i)</?(?:a|abbr|acronym|address|applet|area|article|aside|audio|b|base|bdi|bdo|big|blink|blockquote|body|br|button|canvas|caption|center|cite|code|col|colgroup|data|datalist|dd|del|details|dfn|dialog|dir|div|dl|dt|em|embed|fieldset|figcaption|figure|font|footer|form|frame|frameset|h[1-6]|head|header|hgroup|hr|html|i|iframe|img|input|ins|kbd|label|legend|li|link|main|map|mark|marquee|math|menu|meta|meter|nav|noframes|noscript|object|ol|optgroup|option|output|p|param|picture|pre|progress|q|rp|rt|ruby|s|samp|script|search|section|select|slot|small|source|span|strike|strong|style|sub|summary|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead|time|title|tr|track|tt|u|ul|var|video|wbr)(?:[\s/](?:"[^"]*"|'[^']*'|[^<>"'])*)?>`)
	aiEntity  = regexp.MustCompile(`&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);`)
	aiAddress = regexp.MustCompile(`(?i)[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}\-]+(?:\.[\p{L}\p{N}\-]+)+|[a-z][a-z0-9+.\-]*://[^\s<>"。，、）】」]+|[\p{L}\p{N}][\p{L}\p{N}\-]*(?:\.[\p{L}\p{N}\-]+)+(?::[0-9]+)?(?:[/?#][^\s<>"。，、）】」]*)?`)
	// aiEnding is what a sentence hangs on an address without a space: "…/refunds'dan", "…/refundsで".
	aiEnding    = regexp.MustCompile(`^(?:['’]\p{L}+|[\p{Han}\p{Hiragana}\p{Katakana}\p{Hangul}\p{Thai}][^\s./:@]*)$`)
	aiMailto    = regexp.MustCompile(`(?i)\bmailto:`)
	aiSpaces    = regexp.MustCompile(`[ \t]{2,}`)
	aiEmptyRows = regexp.MustCompile(`\n{3,}`)
)

// maskPersonal takes out of a customer's text what no answer needs. It runs before a text is cut, so no half of
// a number stays.
func maskPersonal(s string) string {
	return maskCards(maskIBANs(aiMailAddress.ReplaceAllString(s, aiMaskedMail)))
}

// ibanLengths are the lengths of the SWIFT registry; without them ordinary words would pass for numbers.
var ibanLengths = map[string]int{
	"AD": 24, "AE": 23, "AL": 28, "AT": 20, "AZ": 28, "BA": 20, "BE": 16, "BG": 22, "BH": 22, "BI": 27, "BR": 29, "BY": 28, "CH": 21, "CR": 22,
	"CY": 28, "CZ": 24, "DE": 22, "DJ": 27, "DK": 18, "DO": 28, "EE": 20, "EG": 29, "ES": 24, "FI": 18, "FK": 18, "FO": 18, "FR": 27, "GB": 22,
	"GE": 22, "GI": 23, "GL": 18, "GR": 27, "GT": 28, "HN": 28, "HR": 21, "HU": 28, "IE": 22, "IL": 23, "IQ": 23, "IS": 26, "IT": 27, "JO": 30,
	"KW": 30, "KZ": 20, "LB": 28, "LC": 32, "LI": 21, "LT": 20, "LU": 20, "LV": 21, "LY": 25, "MC": 27, "MD": 24, "ME": 22, "MK": 19, "MN": 20,
	"MR": 27, "MT": 31, "MU": 30, "NI": 28, "NL": 18, "NO": 15, "OM": 23, "PK": 24, "PL": 28, "PS": 29, "PT": 25, "QA": 29, "RO": 24, "RS": 22,
	"RU": 33, "SA": 24, "SC": 31, "SD": 18, "SE": 24, "SI": 19, "SK": 24, "SM": 27, "SO": 23, "ST": 25, "SV": 28, "TL": 23, "TN": 24, "TR": 26,
	"UA": 29, "VA": 22, "VG": 24, "XK": 20, "YE": 30,
}

func maskIBANs(s string) string {
	var b strings.Builder
	at, before := 0, ' '
	for i, r := range s {
		if i >= at && !unicode.IsLetter(before) && !unicode.IsDigit(before) {
			if n := ibanAt(s[i:]); n > 0 {
				b.WriteString(s[at:i] + aiMaskedIBAN)
				at = i + n
			}
		}
		before = r
	}
	return b.String() + s[at:]
}

// ibanAt is the length in bytes of the IBAN that s starts with, or 0.
func ibanAt(s string) int {
	head := aiIBANHead.FindString(s)
	if head == "" {
		return 0
	}
	want := ibanLengths[strings.ToUpper(head[:2])]
	var number []rune
	gap := 0
	for i, r := range s {
		if len(number) == want {
			if unicode.IsLetter(r) || unicode.IsDigit(r) {
				return 0
			}
			s = s[:i]
			break
		}
		switch {
		case unicode.IsDigit(r):
			number, gap = append(number, rune('0'+digitValue(r))), 0
		case r < utf8.RuneSelf && unicode.IsLetter(r):
			number, gap = append(number, unicode.ToUpper(r)), 0
		case gap < 2 && (unicode.IsSpace(r) || r == '-' || r == '.'):
			gap++
		default:
			return 0
		}
	}
	if want == 0 || len(number) != want {
		return 0
	}
	rest := 0
	for _, r := range slices.Concat(number[4:], number[:4]) {
		if r >= 'A' {
			rest = (rest*100 + int(r-'A') + 10) % 97
		} else {
			rest = (rest*10 + int(r-'0')) % 97
		}
	}
	if rest != 1 {
		return 0
	}
	return len(s)
}

func digitValue(r rune) int {
	for v := range rune(10) {
		if !unicode.IsDigit(r - v - 1) {
			return int(v)
		}
	}
	return 9
}

type digitGroup struct {
	start, end int
	digits     []int
}

func maskCards(s string) string {
	return aiDigitRun.ReplaceAllStringFunc(s, func(run string) string {
		var groups []digitGroup
		open := false
		for i, r := range run {
			if !unicode.IsDigit(r) {
				open = false
				continue
			}
			if !open {
				groups, open = append(groups, digitGroup{start: i}), true
			}
			g := &groups[len(groups)-1]
			g.digits, g.end = append(g.digits, digitValue(r)), i+utf8.RuneLen(r)
		}
		var b strings.Builder
		at := 0
		for i := 0; i < len(groups); i++ {
			for j := min(len(groups), i+19) - 1; j >= i; j-- {
				var digits []int
				for _, g := range groups[i : j+1] {
					digits = append(digits, g.digits...)
				}
				if len(digits) < 13 || len(digits) > 19 || !luhn(digits) {
					continue
				}
				b.WriteString(run[at:groups[i].start] + aiMaskedCard)
				at, i = groups[j].end, j
				break
			}
		}
		return b.String() + run[at:]
	})
}

func luhn(digits []int) bool {
	sum := 0
	for i, d := range slices.Backward(digits) {
		if (len(digits)-1-i)%2 == 1 {
			if d *= 2; d > 9 {
				d -= 9
			}
		}
		sum += d
	}
	return sum%10 == 0 && sum > 0
}

// cutToTokens keeps the start of s that has at most most tokens by the provider's estimate.
func cutToTokens(provider, s string, most int64) string {
	if ai.EstimateTokens(provider, s) <= most {
		return s
	}
	r := []rune(s)
	n := sort.Search(len(r), func(n int) bool { return ai.EstimateTokens(provider, string(r[:n+1])) > most })
	return string(r[:n])
}

func cutRunes(s string, most int) string {
	if r := []rune(s); len(r) > most {
		return string(r[:most])
	}
	return s
}

// addresses calls each for every link and e-mail address in s and puts what it returns in its place.
func addresses(s string, each func(address string) string) string {
	var b strings.Builder
	for {
		m := aiAddress.FindStringIndex(s)
		if m == nil {
			b.WriteString(s)
			return b.String()
		}
		address := addressOf(s[m[0]:m[1]])
		b.WriteString(s[:m[0]])
		if isAddress(address) {
			b.WriteString(each(address))
		} else {
			b.WriteString(address)
		}
		s = s[m[0]+len(address):]
	}
}

// addressOf leaves out what belongs to the sentence or the Markdown around an address.
func addressOf(s string) string {
	round, square := 0, 0
scan:
	for i, r := range s {
		switch r {
		case '(':
			round++
		case '[':
			square++
		case ')':
			round--
		case ']':
			square--
		}
		if round < 0 || square < 0 {
			s = s[:i]
			break scan
		}
	}
	if t := strings.TrimRight(s, ".,;:!?'*_»”’…"); t != "" {
		return t
	}
	return s
}

// aiSentenceStarts are country endings that are also words, as they stand after a full stop without a space.
var aiSentenceStarts = []string{"Al", "Am", "As", "At", "Au", "Az", "Be", "By", "De", "Do", "Es", "Et", "Im", "In", "Is", "It", "Ki", "La", "Me", "My", "Ne", "No", "Se", "So", "Su", "To", "Us", "Ve"}

// isAddress tells an address from a number, a file name with an ending of no country ("fatura.pdf") or two
// sentences without a space between them ("Kapatın.Ve sonra").
func isAddress(s string) bool {
	if strings.Contains(s, "://") || strings.Contains(s, "@") {
		return true
	}
	host, rest := s, ""
	if i := strings.IndexAny(s, ":/?#"); i >= 0 {
		host, rest = s[:i], s[i:]
	}
	if before, last, _ := strings.Cut(host, "."); rest == "" && before != "" && slices.Contains(aiSentenceStarts, last) {
		return false
	}
	host = strings.ToLower(host)
	if strings.HasPrefix(host, "www.") {
		return true
	}
	suffix, icann := publicsuffix.PublicSuffix(host)
	return icann && suffix != host
}

// addressesIn are the addresses as they are written in texts and as a reader sees them, with "&amp;" as "&".
func addressesIn(texts ...string) map[string]bool {
	out := map[string]bool{}
	for _, t := range texts {
		addresses(t, func(a string) string { out[a], out[decodeEntities(a)] = true, true; return a })
	}
	return out
}

// decodeEntities reads only entities that end with a semicolon: HTML also takes "&section=" of an address for "&sect".
func decodeEntities(s string) string {
	return aiEntity.ReplaceAllStringFunc(s, func(entity string) string {
		if r := html.UnescapeString(entity); r == ";" || !strings.HasSuffix(r, ";") {
			return r
		}
		return entity
	})
}

// cleanAIText makes the model's text the plain text a customer may get: without images and HTML, and with no
// address but the known ones.
func cleanAIText(s string, known map[string]bool) string {
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = aiMdImage.ReplaceAllString(s, "")
	for range 5 {
		if !strings.ContainsAny(s, "<&") {
			break
		}
		next := aiAutolink.ReplaceAllString(s, "$1")
		next = decodeEntities(aiHTMLTag.ReplaceAllString(aiHTMLCode.ReplaceAllString(next, " "), " "))
		if next == s {
			break
		}
		s = next
	}
	s = aiMdImage.ReplaceAllString(s, "")
	s = aiMdLink.ReplaceAllStringFunc(s, func(link string) string {
		m := aiMdLink.FindStringSubmatch(link)
		switch {
		case !known[m[2]] || strings.TrimSpace(m[1]) == m[2]:
			return m[1]
		case strings.TrimSpace(m[1]) == "":
			return m[2]
		}
		return m[1] + " (" + m[2] + ")"
	})
	s = addresses(aiMailto.ReplaceAllString(s, ""), func(a string) string {
		if known[a] {
			return a
		}
		for i := range a {
			if known[a[:i]] && aiEnding.MatchString(a[i:]) {
				return a
			}
		}
		return ""
	})
	lines := strings.Split(s, "\n")
	for i, l := range lines {
		lines[i] = strings.TrimSpace(aiSpaces.ReplaceAllString(l, " "))
	}
	return strings.TrimSpace(aiEmptyRows.ReplaceAllString(strings.Join(lines, "\n"), "\n\n"))
}
