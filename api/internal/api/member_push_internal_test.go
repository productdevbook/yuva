package api

import (
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river/rivertype"

	"github.com/productdevbook/yuva/api/internal/oas"
)

// The member apps' own tests open the same file.
func TestDevicePushFixture(t *testing.T) {
	raw, err := os.ReadFile("testdata/device_push.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Key          []byte               `json:"key"`
		DeviceID     uuid.UUID            `json:"device_id"`
		Notification oas.PushNotification `json:"notification"`
		Badge        int64                `json:"badge"`
		Plaintext    string               `json:"plaintext"`
		Payload      string               `json:"payload"`
	}
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	plain := pushPlaintext(f.Notification, f.Badge)
	if string(plain) != f.Plaintext {
		t.Errorf("plaintext %s, want %s", plain, f.Plaintext)
	}
	sealed, err := sealPush(f.Key, f.DeviceID, plain)
	if err != nil {
		t.Fatal(err)
	}
	block, err := aes.NewCipher(f.Key)
	if err != nil {
		t.Fatal(err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		t.Fatal(err)
	}
	for name, payload := range map[string]string{"the file": f.Payload, "a new one": sealed} {
		b, err := base64.StdEncoding.DecodeString(payload)
		if err != nil {
			t.Fatal(err)
		}
		got, err := aead.Open(nil, b[:12], b[12:], []byte(f.DeviceID.String()))
		if err != nil || string(got) != f.Plaintext {
			t.Errorf("%s opens as %q, %v", name, got, err)
		}
	}
}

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
