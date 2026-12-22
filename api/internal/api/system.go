package api

import (
	"context"
	"log/slog"
	"time"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/widget"
)

func (s *Server) GetHealthz(context.Context, oas.GetHealthzRequestObject) (oas.GetHealthzResponseObject, error) {
	return oas.GetHealthz200JSONResponse{Status: oas.Ok}, nil
}

func (s *Server) GetReadyz(ctx context.Context, _ oas.GetReadyzRequestObject) (oas.GetReadyzResponseObject, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	if err := s.st.Pool.Ping(ctx); err != nil {
		s.log.WarnContext(ctx, "not ready", slog.Any("error", err))
		return oas.GetReadyz503ApplicationProblemPlusJSONResponse(errNotReady.body()), nil
	}
	return oas.GetReadyz200JSONResponse{Status: oas.Ok}, nil
}

func (s *Server) GetVersion(context.Context, oas.GetVersionRequestObject) (oas.GetVersionResponseObject, error) {
	signup := oas.VersionSignupInvite
	if s.auth.Signup.Open {
		signup = oas.VersionSignupOpen
	}
	out := oas.GetVersion200JSONResponse{Version: s.version, Signup: signup}
	if s.auth.LocaleCookieDomain != "" {
		out.LocaleCookieDomain = &s.auth.LocaleCookieDomain
	}
	if !s.auth.MemberAppsOff && !s.noPanel {
		out.MemberApps = &oas.MemberAppsSupport{Api: memberAppsAPI, Push: s.relay != nil}
	}
	if s.analytics != nil && !s.noWidget {
		out.AnalyticsScripts = &oas.AnalyticsScripts{
			Script:        widget.HashedPath(widget.AnalyticsScript),
			ConsentScript: widget.HashedPath(widget.AnalyticsConsentScript),
		}
	}
	return out, nil
}

// analyticsScriptPath is the path a script tag written by the server uses for name.
func (s *Server) analyticsScriptPath(name string) string {
	if s.noWidget {
		return "/" + name
	}
	return widget.HashedPath(name)
}
