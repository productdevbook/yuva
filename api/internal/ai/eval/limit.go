package eval

import (
	"context"
	"encoding/json"
	"errors"
	"sync"

	"github.com/productdevbook/yuva/api/internal/ai"
)

const (
	// factor is the regional price assumed until an answer tells it, the dearest there is.
	factor = 110
	// overhead is what the providers add around the texts of a call.
	overhead = 1000
)

var errCostLimit = errors.New("the next call could pass the cost limit")

// limiter lets no call start that could take the sum over limit. It holds back the most each call can cost
// until its real cost is known.
type limiter struct {
	ai.Provider
	// limit is in millionths of a dollar, 0 for none.
	limit int64

	mu    sync.Mutex
	spent int64
}

// ceiling is the most a call can cost. No tokenizer makes more tokens than a text has bytes, which holds where an
// estimate may not.
func ceiling(provider string, req ai.Request) (int64, error) {
	model, err := ai.ModelOf(provider, req.Model)
	if err != nil {
		return 0, err
	}
	schema, err := json.Marshal(req.Schema)
	if err != nil {
		return 0, err
	}
	prompt := int64(len(req.Stable) + len(req.Input) + len(schema) + overhead)
	return model.Cost(ai.Usage{CacheWrite: prompt, Output: req.MaxOutput}, factor), nil
}

func (l *limiter) hold(most int64) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.limit > 0 && l.spent+most > l.limit {
		return errCostLimit
	}
	l.spent += most
	return nil
}

func (l *limiter) settle(most, cost int64) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.spent += cost - most
}

func (l *limiter) total() int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.spent
}

// costOf is what a call that ended with res and err cost, or most when the provider may bill it unseen.
func costOf(model ai.Model, res ai.Result, err error, most int64) int64 {
	if res.Usage != (ai.Usage{}) {
		return model.Cost(res.Usage, max(res.PriceFactor, 100))
	}
	if e, ok := errors.AsType[*ai.Error](err); ok && !e.Uncertain && e.Kind != ai.ErrCut && e.Kind != ai.ErrSchema {
		return 0
	}
	return most
}

func (l *limiter) Complete(ctx context.Context, cred ai.Cred, req ai.Request) (ai.Result, error) {
	model, err := ai.ModelOf(cred.Provider, req.Model)
	if err != nil {
		return ai.Result{}, err
	}
	most, err := ceiling(cred.Provider, req)
	if err != nil {
		return ai.Result{}, err
	}
	if err := l.hold(most); err != nil {
		return ai.Result{}, err
	}
	res, err := l.Provider.Complete(ctx, cred, req)
	l.settle(most, costOf(model, res, err, most))
	return res, err
}

func (l *limiter) Check(ctx context.Context, cred ai.Cred) (ai.Models, error) {
	model, err := ai.ModelOf(cred.Provider, ai.Economy)
	if err != nil {
		return ai.Models{}, err
	}
	most, err := ai.MaxCheckCost(cred.Provider)
	if err != nil {
		return ai.Models{}, err
	}
	if err := l.hold(most); err != nil {
		return ai.Models{}, err
	}
	found, err := l.Provider.Check(ctx, cred)
	l.settle(most, costOf(model, found.Probe, err, most))
	return found, err
}
