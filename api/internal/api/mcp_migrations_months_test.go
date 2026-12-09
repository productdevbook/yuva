package api

import (
	"testing"

	"github.com/productdevbook/yuva/api/internal/oas"
)

func TestMonthsReadySince(t *testing.T) {
	m := func(month string, conversations, done, failed int64) oas.MigrationMonth {
		return oas.MigrationMonth{Month: month, Conversations: conversations, Done: done, Failed: failed}
	}
	for _, c := range []struct {
		name   string
		months []oas.MigrationMonth
		want   string
	}{
		{"all ready", []oas.MigrationMonth{m("2026-01", 2, 2, 0), m("2025-11", 1, 1, 0), m("2025-10", 3, 3, 0)}, "2025-10"},
		{"gap", []oas.MigrationMonth{m("2026-01", 2, 2, 0), m("2025-11", 1, 0, 0), m("2025-10", 3, 3, 0)}, "2026-01"},
		{"failed", []oas.MigrationMonth{m("2026-01", 2, 2, 0), m("2025-12", 1, 1, 1), m("2025-10", 3, 3, 0)}, "2026-01"},
		{"newest not ready", []oas.MigrationMonth{m("2026-01", 2, 1, 0), m("2025-11", 1, 1, 0)}, ""},
		{"empty", nil, ""},
	} {
		if got := monthsReadySince(c.months); got != c.want {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
}
