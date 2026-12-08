package api

import (
	"context"
	"slices"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

func validLocale(l oas.Locale) bool { return l.Valid() }

func validRole(r oas.Role) bool { return r == oas.Owner || r == oas.Admin || r == oas.Agent }

func (s *Server) buildMe(ctx context.Context, q *store.Queries, personID uuid.UUID) (oas.Me, error) {
	p, err := q.GetPerson(ctx, personID)
	if err != nil {
		return oas.Me{}, err
	}
	rows, err := q.ListMemberships(ctx, personID)
	if err != nil {
		return oas.Me{}, err
	}
	me := oas.Me{
		Person: oas.Person{
			Id: p.ID, Email: oas.Email(p.Email), Name: p.Name, Locale: oas.Locale(p.Locale), Availability: oas.Availability(p.Availability),
			AvailabilityUntil: p.AvailabilityUntil, TimeZone: (*oas.TimeZone)(p.TimeZone), NotificationsPausedUntil: p.NotificationsPausedUntil,
			QuietHours: parseQuietHours(p.QuietHours), AvatarUrl: avatarURL(p.ID, p.AvatarKey, p.AvatarVersion),
		},
		Memberships: make([]oas.Membership, 0, len(rows)),
	}
	for _, r := range rows {
		w, err := q.GetWorkspace(ctx, r.WorkspaceID)
		if err != nil {
			return oas.Me{}, err
		}
		ws, err := s.workspaceBodyQ(ctx, q, w)
		if err != nil {
			return oas.Me{}, err
		}
		me.Memberships = append(me.Memberships, oas.Membership{MemberId: r.MemberID, Role: oas.Role(r.Role), Workspace: ws})
	}
	return me, nil
}

func (s *Server) GetMe(ctx context.Context, _ oas.GetMeRequestObject) (oas.GetMeResponseObject, error) {
	p := principalFrom(ctx)
	me, err := s.buildMe(ctx, s.st.Queries, p.personID)
	if err != nil {
		return nil, err
	}
	if p.ssoWorkspace != nil {
		me.Memberships = slices.DeleteFunc(me.Memberships, func(m oas.Membership) bool { return m.Workspace.Id != *p.ssoWorkspace })
	}
	return oas.GetMe200JSONResponse(me), nil
}

func (s *Server) UpdateMe(ctx context.Context, req oas.UpdateMeRequestObject) (oas.UpdateMeResponseObject, error) {
	if err := principalFrom(ctx).ssoScope(nil); err != nil {
		return nil, err
	}
	b := req.Body
	if b.Name == nil && b.Locale == nil && b.Availability == nil && !b.AvailabilityUntil.IsSpecified() && b.TimeZone == nil &&
		!b.NotificationsPausedUntil.IsSpecified() && !b.QuietHours.IsSpecified() {
		return nil, errValidation("send name, locale, availability, availability_until, time_zone, notifications_paused_until or quiet_hours")
	}
	if b.Availability != nil && !b.Availability.Valid() {
		return nil, errValidation("availability must be auto or away")
	}
	if b.Name != nil && len([]rune(*b.Name)) > 200 {
		return nil, errValidation("name is longer than 200 characters")
	}
	if b.Locale != nil && !validLocale(*b.Locale) {
		return nil, errValidation("locale must be a supported language code")
	}
	if b.TimeZone != nil {
		if _, err := zone(string(*b.TimeZone)); err != nil {
			return nil, errValidation("time_zone must be an IANA time zone name, such as Europe/Istanbul")
		}
	}
	now := s.now()
	if until, err := b.AvailabilityUntil.Get(); err == nil && (until.Before(now.Add(minAwayUntil)) || until.After(now.Add(maxAwayUntil))) {
		return nil, errValidation("availability_until must be 1 minute to 30 days ahead")
	}
	if until, err := b.NotificationsPausedUntil.Get(); err == nil && (!until.After(now) || until.After(now.Add(maxNotificationPause))) {
		return nil, errValidation("notifications_paused_until must be in the next 7 days")
	}
	if q, err := b.QuietHours.Get(); err == nil {
		if err := validQuietHours(q); err != nil {
			return nil, err
		}
	}
	personID := principalFrom(ctx).personID
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		p, err := q.LockPerson(ctx, personID)
		if err != nil {
			return err
		}
		set := store.SetPersonPreferencesParams{
			ID: personID, Availability: p.Availability, AvailabilityUntil: p.AvailabilityUntil, TimeZone: p.TimeZone,
			NotificationsPausedUntil: p.NotificationsPausedUntil, QuietHours: p.QuietHours,
		}
		if b.Availability != nil {
			set.Availability, set.AvailabilityUntil = string(*b.Availability), nil
		}
		if b.AvailabilityUntil.IsSpecified() {
			if set.Availability != string(oas.Away) {
				return errValidation("availability_until needs availability away")
			}
			set.AvailabilityUntil = nil
			if until, err := b.AvailabilityUntil.Get(); err == nil {
				set.AvailabilityUntil = &until
			}
		}
		if b.TimeZone != nil {
			set.TimeZone = (*string)(b.TimeZone)
		}
		if b.NotificationsPausedUntil.IsSpecified() {
			set.NotificationsPausedUntil = nil
			if until, err := b.NotificationsPausedUntil.Get(); err == nil {
				set.NotificationsPausedUntil = &until
			}
		}
		if b.QuietHours.IsSpecified() {
			set.QuietHours = nil
			if qh, err := b.QuietHours.Get(); err == nil {
				set.QuietHours = mustJSON(qh)
			}
		}
		if set.QuietHours != nil && set.TimeZone == nil {
			return errValidation("quiet_hours need a time_zone")
		}
		if _, err := q.UpdatePerson(ctx, store.UpdatePersonParams{ID: personID, Name: b.Name, Locale: (*string)(b.Locale)}); err != nil {
			return err
		}
		return q.SetPersonPreferences(ctx, set)
	})
	if err != nil {
		return nil, err
	}
	if b.Availability != nil {
		s.availabilityChanged(ctx, personID, *b.Availability == oas.Auto)
	}
	me, err := s.buildMe(ctx, s.st.Queries, personID)
	if err != nil {
		return nil, err
	}
	return oas.UpdateMe200JSONResponse(me), nil
}

// availabilityChanged tells every workspace of the person about their new availability and, when
// they became available, offers the waiting conversations for assignment.
func (s *Server) availabilityChanged(ctx context.Context, personID uuid.UUID, available bool) {
	members, err := s.st.ListPersonMembers(ctx, personID)
	if err != nil {
		s.log.WarnContext(ctx, "availability changed", "error", err)
		return
	}
	for _, m := range members {
		s.presenceHint(ctx, m.WorkspaceID)
		s.memberPresence(ctx, m.WorkspaceID, m.ID)
		if available {
			s.wakeAssignWaiting(ctx, m.WorkspaceID)
		}
	}
}
