package email

import (
	"slices"
	"strings"
	"unicode"

	"golang.org/x/net/publicsuffix"
	"golang.org/x/text/unicode/norm"
)

// brand is a company whose name phishing borrows. names are what its own mail is signed with; a
// registrable domain is the brand's when domains lists it or its first label is one of labels under
// any public suffix (amazon.de), or when its top-level domain is one the brand runs for itself alone
// (tlds: mail.microsoft). Names that are also everyday words or a mail program's sender name
// stay out: Exchange signs its delivery reports "Microsoft Outlook" from the customer's own domain.
type brand struct {
	names   []string
	domains []string
	labels  []string
	tlds    []string
}

var brands = []brand{
	{[]string{"Amazon", "Amazon.com", "Amazon Web Services", "AWS", "Amazon AWS", "Amazon Prime", "Amazon Pay"}, []string{"amazonaws.com", "amazonses.com", "awscloud.com"}, []string{"amazon", "aws"}, []string{"amazon", "aws", "prime", "audible", "kindle"}},
	{[]string{"Google", "Google Cloud", "Google Cloud Platform", "Google Workspace", "Google Pay", "Gmail"}, []string{"youtube.com", "withgoogle.com"}, []string{"google"}, []string{"google", "goog", "gmail", "youtube", "android", "chrome"}},
	{[]string{"Microsoft", "Microsoft 365", "Office 365", "Microsoft Azure", "Microsoft Teams"}, []string{"microsoftonline.com", "office.com", "office365.com", "azure.com", "windows.com", "sharepointonline.com", "microsoftstore.com", "microsoftstoreemail.com", "skype.com"}, []string{"microsoft"}, []string{"microsoft", "azure", "office", "windows", "xbox", "skype", "bing", "hotmail"}},
	{[]string{"Apple", "Apple ID", "Apple Pay", "iCloud"}, []string{"icloud.com"}, []string{"apple"}, []string{"apple", "beats"}},
	{[]string{"Cloudflare"}, []string{"cloudflareaccess.com", "cloudflarestatus.com"}, []string{"cloudflare"}, nil},
	{[]string{"DigitalOcean"}, nil, []string{"digitalocean"}, nil},
	{[]string{"Dropbox"}, []string{"dropboxmail.com"}, []string{"dropbox"}, nil},
	{[]string{"PayPal"}, []string{"paypal-communication.com", "paypalcorp.com"}, []string{"paypal"}, nil},
	{[]string{"Stripe"}, nil, []string{"stripe"}, nil},
	{[]string{"Klarna"}, nil, []string{"klarna"}, nil},
	{[]string{"Revolut"}, nil, []string{"revolut"}, nil},
	{[]string{"Mastercard"}, nil, []string{"mastercard"}, nil},
	{[]string{"American Express", "Amex"}, []string{"aexp.com"}, []string{"americanexpress", "amex"}, []string{"americanexpress", "amex"}},
	{[]string{"MetaMask"}, []string{"consensys.net", "consensys.io"}, []string{"metamask"}, nil},
	{[]string{"Coinbase"}, nil, []string{"coinbase"}, nil},
	{[]string{"Binance"}, nil, []string{"binance"}, nil},
	{[]string{"Kraken"}, nil, []string{"kraken"}, nil},
	{[]string{"Trust Wallet"}, nil, []string{"trustwallet"}, nil},
	{[]string{"Ledger Wallet", "Ledger Live", "Ledger Nano"}, []string{"ledger.com", "ledger.fr", "ledgerwallet.com"}, nil, nil},
	{[]string{"Trezor"}, []string{"satoshilabs.com"}, []string{"trezor"}, nil},
	{[]string{"Yahoo", "Yahoo Mail"}, []string{"yahooinc.com", "yahoo-inc.com"}, []string{"yahoo"}, []string{"yahoo"}},
	{[]string{"Proton Mail"}, []string{"proton.me", "proton.ch"}, []string{"protonmail"}, nil},
	{[]string{"DHL", "DHL Express", "DHL Paket", "DHL Parcel", "Deutsche Post"}, []string{"dpdhl.com", "dhl-news.com"}, []string{"dhl", "dhlparcel", "deutschepost"}, []string{"dhl"}},
	{[]string{"FedEx", "FedEx Express"}, nil, []string{"fedex"}, []string{"fedex"}},
	{[]string{"United Parcel Service", "UPS Express", "UPS Delivery", "UPS Tracking"}, []string{"upsemail.com"}, []string{"ups"}, []string{"ups"}},
	{[]string{"USPS", "United States Postal Service"}, nil, []string{"usps"}, nil},
	{[]string{"DPD"}, []string{"dpdgroup.com", "dpdlocal.co.uk"}, []string{"dpd"}, nil},
	{[]string{"Royal Mail"}, nil, []string{"royalmail"}, nil},
	{[]string{"GoDaddy"}, []string{"secureserver.net"}, []string{"godaddy"}, []string{"godaddy"}},
	{[]string{"Namecheap"}, []string{"namecheaphosting.com"}, []string{"namecheap"}, nil},
	{[]string{"IONOS", "1&1 IONOS"}, []string{"1and1.com", "1und1.de"}, []string{"ionos"}, nil},
	{[]string{"OVH", "OVHcloud"}, nil, []string{"ovh", "ovhcloud"}, nil},
	{[]string{"Hostinger"}, nil, []string{"hostinger"}, nil},
}

// brandServiceWords are left out of a display name before it is compared.
var brandServiceWords = map[string]bool{
	"the": true, "support": true, "security": true, "team": true, "billing": true, "account": true, "accounts": true,
	"service": true, "services": true, "notification": true, "notifications": true, "alert": true, "alerts": true,
	"no": true, "not": true, "do": true, "reply": true, "noreply": true, "donotreply": true,
	"help": true, "helpdesk": true, "desk": true, "center": true, "centre": true, "customer": true, "care": true,
	"inc": true, "llc": true, "ltd": true, "corp": true, "corporation": true,
}

var brandByName = func() map[string]*brand {
	out := map[string]*brand{}
	for i := range brands {
		for _, n := range brands[i].names {
			out[brandKey(n)] = &brands[i]
		}
	}
	return out
}()

// brandKey is a display name without case, accents, punctuation, spaces and service words.
func brandKey(name string) string {
	name = strings.Map(func(r rune) rune {
		if r == '™' || r == '℠' || unicode.Is(unicode.Cf, r) {
			return -1
		}
		return r
	}, name)
	name = strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		return unicode.ToLower(r)
	}, norm.NFKD.String(name))
	words := strings.FieldsFunc(name, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	return strings.Join(slices.DeleteFunc(words, func(w string) bool { return brandServiceWords[w] }), "")
}

// BorrowsBrand reports a From address whose display name is a known brand's name and nothing else,
// while its domain is not the brand's.
func BorrowsBrand(from Address) bool {
	b := brandByName[brandKey(from.Name)]
	if b == nil {
		return false
	}
	domain := strings.TrimSuffix(strings.ToLower(Domain(from.Email)), ".")
	if domain == "" {
		return false
	}
	registrable, err := publicsuffix.EffectiveTLDPlusOne(domain)
	if err != nil {
		registrable = domain
	}
	if slices.Contains(b.domains, registrable) {
		return false
	}
	// Under a private suffix (github.io) anyone registers the first label.
	suffix, icann := publicsuffix.PublicSuffix(domain)
	if !icann {
		return true
	}
	if slices.Contains(b.tlds, suffix) {
		return false
	}
	label, _, _ := strings.Cut(registrable, ".")
	return !slices.Contains(b.labels, label)
}
