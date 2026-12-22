package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/productdevbook/yuva/api/internal/apppush"
	"github.com/productdevbook/yuva/api/internal/config"
	"github.com/productdevbook/yuva/api/internal/pushrelay"
)

func pushRelay(ctx context.Context, log *slog.Logger, args []string) error {
	if len(args) > 0 {
		return errors.New("usage: yuva push-relay")
	}
	cfg, err := config.LoadRelay()
	if err != nil {
		return err
	}
	relay := pushrelay.New(pushrelay.Deps{
		Config: cfg,
		Log:    log,
		Push:   &apppush.Client{HTTP: &http.Client{Timeout: 15 * time.Second}},
	})
	srv := &http.Server{
		Addr:              cfg.ListenAddr,
		Handler:           relay.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 25*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdown)
	}()
	if cfg.ClientIPHeader == "" {
		log.Warn("YUVA_CLIENT_IP_HEADER is not set; behind a proxy every server counts as one address and only 10 a day get a key")
	}
	log.Info("push relay listening", slog.String("addr", cfg.ListenAddr), slog.String("version", buildVersion()),
		slog.Bool("apns", cfg.APNs != nil), slog.Bool("fcm", cfg.FCM != nil), slog.Int("blocked", len(cfg.Blocked)))
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-stopped
	return nil
}
