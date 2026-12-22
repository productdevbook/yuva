package api_test

import (
	"context"
	"math"
	"strings"
	"testing"

	"github.com/productdevbook/yuva/api/internal/api"
)

func TestPDFMemory(t *testing.T) {
	t.Parallel()
	for limit, most := range map[int64]uint64{math.MaxInt64: 384 << 20, 4 << 30: 384 << 20, 900 << 20: 300 << 20} {
		if got := api.PDFMemory(limit); got == 0 || got >= most {
			t.Errorf("under a limit of %d MiB the parsing stops at %d MiB, want below %d", limit>>20, got>>20, most>>20)
		}
	}
}

func TestPDFOf100FullPages(t *testing.T) {
	t.Parallel()
	page := strings.Repeat("0 0 m 9 9 l S\n", 7_000)
	data := testPDFWith(100, "", func(int) string { return page })
	if _, err := api.ReadAIFile(context.Background(), data, "book.pdf"); err != nil {
		t.Errorf("a PDF of 100 pages and %d KiB: %v", len(data)>>10, err)
	}
}
