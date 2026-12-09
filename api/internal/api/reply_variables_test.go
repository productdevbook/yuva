package api

import (
	"slices"
	"strings"
	"testing"
)

func TestReplyVariablesNeverLeakTemplateSyntax(t *testing.T) {
	v := replyValues{contact: "  Ayşe   Yılmaz ", member: "Support", inbox: "Support"}
	cases := map[string]string{
		"Hi {{contact.first_name}}, {{ member.name }} here":     "Hi Ayşe, Support here",
		"{{contact.name}} / {{member.first_name}} / {{inbox.name}}": "Ayşe   Yılmaz / Support / Support",
		"Hello {{contact.nickname}}!":                          "Hello !",
		"{{}}{{ }}{{contact.first_name}}":                      "Ayşe",
		"{{{contact.first_name}}}":                             "{Ayşe}",
		"no variables":                                         "no variables",
	}
	for in, want := range cases {
		if got := v.expand(in); got != want {
			t.Errorf("expand(%q) = %q, want %q", in, got, want)
		}
	}
	empty := replyValues{inbox: "Support", member: "Support"}
	for _, in := range []string{"Hi {{contact.first_name}}.", "Hi {{contact.name}}.", "Hi {{contact.unknown}}."} {
		if got := empty.expand(in); got != "Hi ." {
			t.Errorf("empty contact: expand(%q) = %q", in, got)
		}
	}
	untrusted := replyValues{contact: "{{inbox.name}}", inbox: "Support"}
	if got := untrusted.expand("Hi {{contact.name}}"); got != "Hi {{inbox.name}}" {
		t.Errorf("a value was expanded again: %q", got)
	}
}

func TestReplyVariablesRefusedAtSave(t *testing.T) {
	for _, ok := range []string{"Hi {{contact.first_name}}", "Hi {{ inbox.name }}", "plain { text }"} {
		if err := checkVariables(ok, "body"); err != nil {
			t.Errorf("%q refused: %v", ok, err)
		}
	}
	for _, bad := range []string{"Hi {{contact.nickname}}", "Hi {{}}", "Hi {{contact.name}", "Hi contact.name}}", "{{{{inbox.name}}}}", "{{ Contact.Name }}"} {
		if err := checkVariables(bad, "body"); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
	if got := usedVariables("{{inbox.name}} {{contact.name}} {{inbox.name}}"); !slices.Equal(got, []string{"inbox.name", "contact.name"}) {
		t.Errorf("used %v", got)
	}
	for _, v := range replyVariables {
		if strings.Contains(replyValues{}.expand("{{"+v.Key+"}}"), "{") {
			t.Errorf("%s left braces", v.Key)
		}
	}
}
