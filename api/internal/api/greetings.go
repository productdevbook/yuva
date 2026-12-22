package api

import (
	"slices"
	"strings"

	"github.com/productdevbook/yuva/api/internal/oas"
)

const maxTextLanguages = 50

// textsByLanguage checks a visitor text's translations by language tag and keys them in lower case;
// key names the field in errors.
func textsByLanguage(key string, in map[string]string) (map[string]string, error) {
	if len(in) > maxTextLanguages {
		return nil, errValidation(key + " has at most 50 languages")
	}
	tags := make([]string, 0, len(in))
	for tag := range in {
		tags = append(tags, tag)
	}
	slices.Sort(tags)
	out := make(map[string]string, len(in))
	for _, tag := range tags {
		if len(tag) > 35 || !languagePattern.MatchString(tag) {
			return nil, errValidation(key + " keys must be language tags such as tr or pt-BR")
		}
		lower := strings.ToLower(tag)
		if _, ok := out[lower]; ok {
			return nil, errValidation(key + " keys must be unique: " + lower)
		}
		text, err := trimmed(in[tag], 1, 500, key+"."+tag)
		if err != nil {
			return nil, err
		}
		if strings.ContainsRune(text, 0) {
			return nil, errValidation(key + "." + tag + " must be plain text")
		}
		out[lower] = text
	}
	return out, nil
}

// greetingTranslations is textsByLanguage for a greeting; field is the object it is in, whose own
// greeting is what other languages see.
func greetingTranslations(field, greeting string, in map[string]string) (map[string]string, error) {
	out, err := textsByLanguage(field+".greeting_translations", in)
	if err != nil {
		return nil, err
	}
	if len(out) > 0 && strings.TrimSpace(greeting) == "" {
		return nil, errValidation(field + ".greeting is required when greeting_translations is set")
	}
	return out, nil
}

func greetingIn(accept, greeting string, texts map[string]string) string {
	if text, ok := inOwnLanguage(texts, accept); ok {
		return text
	}
	return greeting
}

func clientBranding(b oas.InboxBranding, accept string) oas.ClientInboxBranding {
	out := oas.ClientInboxBranding{Color: b.Color, LogoUrl: b.LogoUrl}
	if b.Greeting != nil {
		var texts map[string]string
		if b.GreetingTranslations != nil {
			texts = *b.GreetingTranslations
		}
		out.Greeting = new(greetingIn(accept, *b.Greeting, texts))
	}
	return out
}
