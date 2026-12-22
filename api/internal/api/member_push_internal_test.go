package api

import (
	"errors"
	"testing"
	"time"

	"github.com/riverqueue/river/rivertype"
)

func TestDevicePushAgain(t *testing.T) {
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	expires := now.Add(time.Hour)
	if err := devicePushAgain(false, time.Minute, expires, now); err != nil {
		t.Errorf("done: %v", err)
	}
	if err := devicePushAgain(true, 0, expires, now); !errors.Is(err, errPushRetry) {
		t.Errorf("retry: %v", err)
	}
	if err := devicePushAgain(true, 2*time.Hour, expires, now); err != nil {
		t.Errorf("a wait past the time to live: %v", err)
	}
	var snooze *rivertype.JobSnoozeError
	if err := devicePushAgain(true, time.Minute, expires, now); !errors.As(err, &snooze) || snooze.Duration != time.Minute {
		t.Errorf("a wait: %v", err)
	}
}
