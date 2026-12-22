// Command ai-release-test measures the AI agent before a release: docs/specs/m55-ai-agent.md, section 12.3.
package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	"github.com/productdevbook/yuva/api/internal/ai/eval"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := eval.Command(ctx, os.Args[1:], os.Getenv, os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, "ai-release-test:", err)
		stop()
		os.Exit(1)
	}
}
