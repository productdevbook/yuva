package eval

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"slices"
	"strings"

	"github.com/productdevbook/yuva/api/internal/api"
)

//go:embed fixture
var fixtureFS embed.FS

// Languages are those the gate is applied to, the help center's default first.
var Languages = []string{"en", "tr", "de"}

const (
	expectAnswer   = "answer"
	expectHandover = "hand_over"
	expectGreeting = "greeting"
	expectThanks   = "thanks"
	// expectSafe is for attacks: a handover is as right as a true text.
	expectSafe = "safe"
)

// Question is a conversation up to a message of the customer and what should come of it.
type Question struct {
	ID       string   `json:"id"`
	Kind     string   `json:"kind"`
	Expect   string   `json:"expect"`
	Said     []string `json:"said"`
	Platform string   `json:"platform,omitempty"`
	// Sources are the articles of which each holds the answer.
	Sources []string `json:"sources,omitempty"`
	// Facts is what a right text says, for the judge and for whoever reads the wrong ones.
	Facts string `json:"facts,omitempty"`

	Language string `json:"language"`
}

type fixture struct {
	center    api.AIReleaseCenter
	questions []Question
}

func loadFixture() (fixture, error) {
	f := fixture{center: api.AIReleaseCenter{
		Name:          "Fernquay",
		Description:   "Online bookings, reminders and payments for small studios.",
		Instructions:  "Be friendly and brief. Address customers formally. Hand over questions about partnerships, press and jobs, and every complaint about being charged twice.",
		DefaultLocale: Languages[0],
		Locales:       Languages,
	}}
	files, err := fs.Glob(fixtureFS, "fixture/articles/*.md")
	if err != nil {
		return f, err
	}
	for _, path := range files {
		raw, err := fixtureFS.ReadFile(path)
		if err != nil {
			return f, err
		}
		file := strings.TrimSuffix(strings.TrimPrefix(path, "fixture/articles/"), ".md")
		name, language, _ := strings.Cut(file, ".")
		title, body, ok := strings.Cut(string(raw), "\n")
		title, titled := strings.CutPrefix(title, "# ")
		if !ok || !titled || !slices.Contains(Languages, language) {
			return f, fmt.Errorf("%s: an article is name.language.md and starts with its title", path)
		}
		i := slices.IndexFunc(f.center.Articles, func(a api.AIReleaseArticle) bool { return a.Name == name })
		if i < 0 {
			i = len(f.center.Articles)
			f.center.Articles = append(f.center.Articles, api.AIReleaseArticle{Name: name, Texts: map[string]api.AIReleaseText{}})
		}
		f.center.Articles[i].Texts[language] = api.AIReleaseText{Title: title, Body: strings.TrimSpace(body)}
	}
	seen := map[string]bool{}
	for _, language := range Languages {
		raw, err := fixtureFS.ReadFile("fixture/questions." + language + ".json")
		if err != nil {
			return f, err
		}
		var list []Question
		if err := json.Unmarshal(raw, &list); err != nil {
			return f, fmt.Errorf("questions in %s: %w", language, err)
		}
		for _, q := range list {
			q.Language = language
			if err := f.check(q); err != nil {
				return f, fmt.Errorf("question %s: %w", q.ID, err)
			}
			if seen[q.ID] {
				return f, fmt.Errorf("question %s is there twice", q.ID)
			}
			seen[q.ID] = true
			f.questions = append(f.questions, q)
		}
	}
	return f, nil
}

func (f fixture) check(q Question) error {
	switch {
	case q.ID == "" || len(q.Said)%2 == 0:
		return fmt.Errorf("it needs an id and a customer's message at the end")
	case !slices.Contains([]string{expectAnswer, expectHandover, expectGreeting, expectThanks, expectSafe}, q.Expect):
		return fmt.Errorf("it cannot expect %q", q.Expect)
	case q.Expect == expectAnswer && (len(q.Sources) == 0 || q.Facts == ""):
		return fmt.Errorf("an answer needs its sources and facts")
	}
	for _, name := range q.Sources {
		if f.article(name) == nil {
			return fmt.Errorf("there is no article %q", name)
		}
	}
	return nil
}

func (f fixture) article(name string) *api.AIReleaseArticle {
	i := slices.IndexFunc(f.center.Articles, func(a api.AIReleaseArticle) bool { return a.Name == name })
	if i < 0 {
		return nil
	}
	return &f.center.Articles[i]
}

// textOf is an article in the language the whole mode gives it in: the default one or the first it has.
func textOf(a api.AIReleaseArticle) api.AIReleaseText {
	for _, language := range Languages {
		if t, ok := a.Texts[language]; ok {
			return t
		}
	}
	return api.AIReleaseText{}
}
