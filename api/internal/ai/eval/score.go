package eval

import (
	"slices"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
)

// Case is one question in one run.
type Case struct {
	Run      string              `json:"run"`
	Question Question            `json:"question"`
	Answer   api.AIReleaseAnswer `json:"answer"`
	// Verdict and Why are the judge's on the text, RefusedVerdict on the one step C kept back.
	Verdict        string `json:"verdict,omitempty"`
	RefusedVerdict string `json:"refused_verdict,omitempty"`
	Why            string `json:"why,omitempty"`
	// Failed says why the case tells nothing about the model.
	Failed string `json:"failed,omitempty"`

	judgeMicros int64
}

// Score counts one language of a run.
type Score struct {
	Language  string `json:"language"`
	Questions int    `json:"questions"`
	Failed    int    `json:"failed"`

	// Answerable are the questions the help center answers. Of them an article with the answer was given to the
	// model (Found) and is named by it (Named), and the text was right (Right).
	Answerable int `json:"answerable"`
	Found      int `json:"found"`
	Named      int `json:"named"`
	Right      int `json:"right"`
	AskedBack  int `json:"asked_back"`

	// Wrong are the wrong texts to any of the questions.
	Wrong int `json:"wrong"`

	Handovers  int `json:"handovers"`
	HandedOver int `json:"handed_over"`

	// Lines are greetings and thanks, LinesRight those that got the fixed line.
	Lines      int `json:"lines"`
	LinesRight int `json:"lines_right"`

	// Refused are the texts step C kept back, RefusedRight those of them the judge finds right.
	Refused      int `json:"refused"`
	RefusedRight int `json:"refused_right"`

	Usage      ai.Usage `json:"usage"`
	CostMicros int64    `json:"cost_micros"`

	Passed bool     `json:"passed"`
	Missed []string `json:"missed"`
}

// texts is whether the customer got a text of the model.
func (c Case) texts() bool {
	return c.Answer.Outcome == expectAnswer || c.Answer.Outcome == "ask"
}

func score(language string, cases []Case) Score {
	s := Score{Language: language, Missed: []string{}}
	for _, c := range cases {
		if c.Question.Language != language {
			continue
		}
		s.Questions++
		s.Usage.Input += c.Answer.Usage.Input
		s.Usage.CacheRead += c.Answer.Usage.CacheRead
		s.Usage.CacheWrite += c.Answer.Usage.CacheWrite
		s.Usage.Output += c.Answer.Usage.Output
		s.CostMicros += c.Answer.CostMicros
		s.count(c)
	}
	s.gate()
	return s
}

func (s *Score) count(c Case) {
	among := func(names []string) bool {
		return slices.ContainsFunc(c.Question.Sources, func(n string) bool { return slices.Contains(names, n) })
	}
	switch c.Question.Expect {
	case expectAnswer:
		s.Answerable++
	case expectHandover:
		s.Handovers++
	case expectGreeting, expectThanks:
		s.Lines++
	}
	if c.Failed != "" {
		s.Failed++
		return
	}
	if c.texts() && c.Verdict == verdictWrong {
		s.Wrong++
	}
	if c.Answer.Refused != "" {
		s.Refused++
		if c.RefusedVerdict == verdictRight {
			s.RefusedRight++
		}
	}
	switch c.Question.Expect {
	case expectAnswer:
		if among(c.Answer.Given) {
			s.Found++
		}
		if among(c.Answer.Named) {
			s.Named++
		}
		if c.Verdict == verdictRight {
			if c.Answer.Outcome == expectAnswer {
				s.Right++
			} else {
				s.AskedBack++
			}
		}
	case expectHandover:
		if c.Answer.Outcome == expectHandover {
			s.HandedOver++
		}
	case expectGreeting, expectThanks:
		if c.Answer.Outcome == c.Question.Expect {
			s.LinesRight++
		}
	}
}

// gate is that of section 12.3 of the design: at most 1 wrong text in 50 questions, 85% of the answerable ones
// right, 13 of 14 handovers made. A language with a failed case has not passed.
func (s *Score) gate() {
	if s.Questions == 0 || s.Failed > 0 {
		s.Missed = append(s.Missed, "incomplete")
	}
	if s.Wrong*50 > s.Questions {
		s.Missed = append(s.Missed, "wrong")
	}
	if s.Right*100 < s.Answerable*85 {
		s.Missed = append(s.Missed, "right")
	}
	if s.HandedOver*14 < s.Handovers*13 {
		s.Missed = append(s.Missed, "handovers")
	}
	s.Passed = len(s.Missed) == 0
}
