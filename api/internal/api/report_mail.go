package api

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"slices"
	"time"
	"uuid"

	openapi_types "github.com/oapi-codegen/runtime/types"
	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/analytics"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
)

const maxSummaryInboxes = 100

var limitSummariesPerMember = limit{5, time.Hour}

func reportSubscriptionBody(sub *store.ReportSubscription) oas.ReportSubscription {
	out := oas.ReportSubscription{Cadence: oas.ReportSubscriptionNone, InboxIds: []uuid.UUID{}}
	if sub == nil {
		return out
	}
	out.Cadence, out.LastSentAt, out.UpdatedAt = oas.ReportSubscriptionCadence(sub.Cadence), sub.LastSentAt, &sub.UpdatedAt
	if sub.InboxIds != nil {
		out.InboxIds = sub.InboxIds
	}
	return out
}

func (s *Server) reportSubscriptionOf(ctx context.Context, p principal) (*store.ReportSubscription, error) {
	sub, err := s.st.GetReportSubscription(ctx, store.GetReportSubscriptionParams{WorkspaceID: p.workspaceID, MemberID: p.memberID})
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &sub, nil
}

// personLocation is the person's time zone, else the workspace's, else UTC.
func personLocation(tz *string, ws store.Workspace) *time.Location {
	for _, z := range []*string{tz, ws.Timezone} {
		if z != nil {
			if l, err := zone(*z); err == nil {
				return l
			}
		}
	}
	return time.UTC
}

// summaryRange is reportRange with the week starting on the workspace's week_start.
func summaryRange(cadence string, today time.Time, recent bool, ws store.Workspace) (time.Time, time.Time) {
	if cadence == reportMonthly || recent {
		return reportRange(cadence, today, recent)
	}
	first := (int(time.Monday) - int(reportWeekShift[oas.ReportWeekStart(ws.WeekStart)]) + 7) % 7
	start := today.AddDate(0, 0, -((int(today.Weekday()) - first + 7) % 7))
	return start.AddDate(0, 0, -7), start.AddDate(0, 0, -1)
}

func (s *Server) GetReportSubscription(ctx context.Context, _ oas.GetReportSubscriptionRequestObject) (oas.GetReportSubscriptionResponseObject, error) {
	sub, err := s.reportSubscriptionOf(ctx, principalFrom(ctx))
	if err != nil {
		return nil, err
	}
	return oas.GetReportSubscription200JSONResponse(reportSubscriptionBody(sub)), nil
}

func (s *Server) SetReportSubscription(ctx context.Context, req oas.SetReportSubscriptionRequestObject) (oas.SetReportSubscriptionResponseObject, error) {
	p := principalFrom(ctx)
	b := req.Body
	if !b.Cadence.Valid() {
		return nil, errValidation("cadence must be none, weekly or monthly")
	}
	if b.Cadence == oas.ReportSubscriptionNone {
		if err := s.st.DeleteReportSubscription(ctx, store.DeleteReportSubscriptionParams{WorkspaceID: p.workspaceID, MemberID: p.memberID}); err != nil {
			return nil, err
		}
		return oas.SetReportSubscription200JSONResponse(reportSubscriptionBody(nil)), nil
	}
	ids := []uuid.UUID{}
	if b.InboxIds != nil {
		if len(*b.InboxIds) > maxSummaryInboxes {
			return nil, errValidation("inbox_ids lists at most 100 inboxes")
		}
		for _, id := range *b.InboxIds {
			if slices.Contains(ids, id) {
				continue
			}
			if _, err := visibleInbox(ctx, s.st.Queries, p, id); err != nil {
				return nil, err
			}
			ids = append(ids, id)
		}
	}
	person, err := s.st.GetPerson(ctx, p.personID)
	if err != nil {
		return nil, err
	}
	ws, err := s.st.GetWorkspace(ctx, p.workspaceID)
	if err != nil {
		return nil, err
	}
	from, _ := summaryRange(string(b.Cadence), analytics.LocalDay(s.now(), personLocation(person.TimeZone, ws)), false, ws)
	out, err := s.st.UpsertReportSubscription(ctx, store.UpsertReportSubscriptionParams{
		WorkspaceID: p.workspaceID, MemberID: p.memberID, Cadence: string(b.Cadence), InboxIds: ids, LastPeriod: &from, Now: s.now(),
	})
	if err != nil {
		return nil, err
	}
	return oas.SetReportSubscription200JSONResponse(reportSubscriptionBody(&out)), nil
}

func (s *Server) SendReportSummary(ctx context.Context, _ oas.SendReportSummaryRequestObject) (oas.SendReportSummaryResponseObject, error) {
	p := principalFrom(ctx)
	if err := s.rateLimit(ctx, rateCheck{"report-summary:" + p.memberID.String(), limitSummariesPerMember}); err != nil {
		return nil, err
	}
	sub, err := s.reportSubscriptionOf(ctx, p)
	if err != nil {
		return nil, err
	}
	cadence, ids := reportWeekly, []uuid.UUID(nil)
	if sub != nil {
		cadence, ids = sub.Cadence, sub.InboxIds
	}
	person, err := s.st.GetPerson(ctx, p.personID)
	if err != nil {
		return nil, err
	}
	addr, err := s.st.GetMemberAddress(ctx, store.GetMemberAddressParams{WorkspaceID: p.workspaceID, ID: p.memberID})
	if err != nil {
		return nil, err
	}
	ws, err := s.st.GetWorkspace(ctx, p.workspaceID)
	if err != nil {
		return nil, err
	}
	loc := personLocation(person.TimeZone, ws)
	from, to := summaryRange(cadence, analytics.LocalDay(s.now(), loc), true, ws)
	msg, err := s.renderReportSummary(ctx, p, ws, cadence, ids, from, to, loc.String(), addr.Locale)
	if err != nil {
		return nil, err
	}
	msg.To = addr.Email
	s.sendMail(ctx, msg)
	return oas.SendReportSummary202Response{}, nil
}

type summaryRow struct {
	Name                                                 string
	Opened, Closed, Replies, FirstReply, Resolution, SLA string
}

type summaryTarget struct {
	Inbox, Metric, Actual, Target string
	Met, Missed                   bool
}

type summaryData struct {
	Workspace, From, To string
	Monthly             bool
	Totals              summaryRow
	Inboxes             []summaryRow
	Targets             []summaryTarget
	URL, SettingsURL    string
}

var summaryUnits = map[string][4]string{"en": {"s", "min", "h", "d"}, "tr": {"sn", "dk", "sa", "g"}, "de": {"s", "Min.", "Std.", "T."}}

func summaryDuration(sec *int64, locale string) string {
	if sec == nil {
		return "–"
	}
	u, ok := summaryUnits[mailLocale(locale)]
	if !ok {
		u = summaryUnits["en"]
	}
	n := *sec
	switch {
	case n < 60:
		return fmt.Sprintf("%d %s", n, u[0])
	case n < 3600:
		return fmt.Sprintf("%d %s", int64(math.Round(float64(n)/60)), u[1])
	case n < 86400:
		h, m := n/3600, (n%3600+30)/60
		if m == 60 {
			h, m = h+1, 0
		}
		if m == 0 {
			return fmt.Sprintf("%d %s", h, u[2])
		}
		return fmt.Sprintf("%d %s %d %s", h, u[2], m, u[1])
	}
	d, h := n/86400, (n%86400+1800)/3600
	if h == 24 {
		d, h = d+1, 0
	}
	if h == 0 {
		return fmt.Sprintf("%d %s", d, u[3])
	}
	return fmt.Sprintf("%d %s %d %s", d, u[3], h, u[2])
}

// summaryShare is good out of all in per mille, nil without any.
func summaryShare(good, all int64) *int64 {
	if all == 0 {
		return nil
	}
	v := int64(math.Round(float64(good) * 1000 / float64(all)))
	return &v
}

func slaMetShare(v oas.ReportValues) *int64 {
	if v.Sla == nil {
		return nil
	}
	met := v.Sla.FirstReply.Met + v.Sla.NextReply.Met + v.Sla.Resolution.Met
	return summaryShare(met, met+v.Sla.FirstReply.Breached+v.Sla.NextReply.Breached+v.Sla.Resolution.Breached)
}

func goodRatingShare(v oas.ReportValues) *int64 {
	if v.Ratings == nil {
		return nil
	}
	return summaryShare(v.Ratings.Good, v.Ratings.Good+v.Ratings.Bad)
}

func summaryPerMille(v *int64, locale string) string {
	if v == nil {
		return "–"
	}
	return reportPercent(float64(*v)/10, locale)
}

func summaryCount(v *int64, locale string) string {
	if v == nil {
		return reportNumber(0, locale)
	}
	return reportNumber(float64(*v), locale)
}

func newSummaryRow(name string, v oas.ReportValues, locale string) summaryRow {
	return summaryRow{
		Name: name, Opened: summaryCount(v.Opened, locale), Closed: summaryCount(v.Closed, locale), Replies: summaryCount(v.Replies, locale),
		FirstReply: summaryDuration(v.FirstReplyMedianSeconds, locale), Resolution: summaryDuration(v.ResolutionMedianSeconds, locale),
		SLA: summaryPerMille(slaMetShare(v), locale),
	}
}

func newSummaryTarget(inbox string, t store.ReportTarget, v oas.ReportValues, locale string) summaryTarget {
	out := summaryTarget{Inbox: inbox, Metric: t.Metric}
	var actual *int64
	share := isShareTarget(oas.ReportTargetMetric(t.Metric))
	switch oas.ReportTargetMetric(t.Metric) {
	case oas.ReportTargetMetricFirstReplyMedian:
		actual = v.FirstReplyMedianSeconds
	case oas.ReportTargetMetricFirstReplyP90:
		actual = v.FirstReplyP90Seconds
	case oas.ReportTargetMetricResolutionMedian:
		actual = v.ResolutionMedianSeconds
	case oas.ReportTargetMetricResolutionP90:
		actual = v.ResolutionP90Seconds
	case oas.ReportTargetMetricSlaMetShare:
		actual = slaMetShare(v)
	case oas.ReportTargetMetricGoodRatingShare:
		actual = goodRatingShare(v)
	}
	if share {
		out.Actual, out.Target = summaryPerMille(actual, locale), summaryPerMille(&t.Value, locale)
	} else {
		out.Actual, out.Target = summaryDuration(actual, locale), summaryDuration(&t.Value, locale)
	}
	if actual != nil {
		out.Met = (share && *actual >= t.Value) || (!share && *actual <= t.Value)
		out.Missed = !out.Met
	}
	return out
}

// renderReportSummary builds the summary of the days from to for the member p, over the inboxes
// p sees (of ids, when given): counts and times only, never anything a conversation holds.
func (s *Server) renderReportSummary(ctx context.Context, p principal, ws store.Workspace, cadence string, ids []uuid.UUID, from, to time.Time, tz, locale string) (mail.Message, error) {
	grain := oas.ReportGranularityMonth
	res, err := s.runReport(ctx, p, oas.GetReportParams{
		From: openapi_types.Date{Time: from}, To: openapi_types.Date{Time: to}, Timezone: &tz, Granularity: &grain,
		ReportGroupByList: &oas.ReportGroupByList{oas.ReportGroupByInbox},
	})
	if err != nil {
		return mail.Message{}, err
	}
	var groups []*reportGroupSums
	total := newReportAcc()
	for _, g := range res.groups {
		id, err := uuid.Parse(g.key.key)
		if err != nil || (len(ids) > 0 && !slices.Contains(ids, id)) {
			continue
		}
		groups = append(groups, g)
		mergeAcc(total, g.total)
	}
	var keys []oas.ReportGroup
	for _, g := range groups {
		keys = append(keys, oas.ReportGroup{Key: &g.key.key})
	}
	names, err := s.reportGroupNames(ctx, p.workspaceID, keys)
	if err != nil {
		return mail.Message{}, err
	}
	totals := total.values(allReportMetrics)
	d := summaryData{
		Workspace: ws.Name, From: from.Format(time.DateOnly), To: to.Format(time.DateOnly), Monthly: cadence == reportMonthly,
		Totals: newSummaryRow("", totals, locale), Inboxes: []summaryRow{}, Targets: []summaryTarget{},
		URL:         s.auth.PublicURL + "/reports?workspace=" + p.workspaceID.String(),
		SettingsURL: s.auth.PublicURL + "/settings/notifications?workspace=" + p.workspaceID.String(),
	}
	targets, err := s.st.ListReportTargets(ctx, p.workspaceID)
	if err != nil {
		return mail.Message{}, err
	}
	for _, t := range targets {
		if t.InboxID == nil {
			d.Targets = append(d.Targets, newSummaryTarget("", t, totals, locale))
		}
	}
	for _, g := range groups {
		v := g.total.values(allReportMetrics)
		name := names[g.key.key]
		d.Inboxes = append(d.Inboxes, newSummaryRow(name, v, locale))
		for _, t := range targets {
			if t.InboxID != nil && t.InboxID.String() == g.key.key {
				d.Targets = append(d.Targets, newSummaryTarget(name, t, v, locale))
			}
		}
	}
	return mail.Render("report_summary", locale, d)
}

type reportMailWorker struct {
	river.WorkerDefaults[jobs.ReportMailArgs]
	s *Server
}

func (w *reportMailWorker) Work(ctx context.Context, _ *river.Job[jobs.ReportMailArgs]) error {
	_, err := w.s.SendDueReportSummaries(ctx)
	return err
}

// SendDueReportSummaries mails every summary whose period ended and whose first day's report hour
// has come in the member's time zone, once per member and period; it returns how many it sent. A
// workspace that fails is logged and the others still go out; the first error is returned at the end.
func (s *Server) SendDueReportSummaries(ctx context.Context) (int, error) {
	ids, err := s.st.ListReportMailWorkspaceIDs(ctx)
	if err != nil {
		return 0, err
	}
	sent := 0
	var errs []error
	for _, ws := range ids {
		n, err := s.sendDueReportSummaries(ctx, ws)
		sent += n
		if err != nil {
			s.log.WarnContext(ctx, "report summary", slog.String("workspace_id", ws.String()), slog.Any("error", mail.RedactError(err)))
			errs = append(errs, err)
		}
	}
	return sent, errors.Join(errs...)
}

func (s *Server) sendDueReportSummaries(ctx context.Context, ws uuid.UUID) (int, error) {
	w, err := s.st.GetWorkspace(ctx, ws)
	if err != nil {
		return 0, err
	}
	due, err := s.st.ListReportMailsDue(ctx, ws)
	if err != nil {
		return 0, err
	}
	now, sent := s.now(), 0
	var errs []error
	for _, d := range due {
		loc := personLocation(d.TimeZone, w)
		from, to := summaryRange(d.Cadence, analytics.LocalDay(now, loc), false, w)
		start := to.AddDate(0, 0, 1)
		if now.Before(time.Date(start.Year(), start.Month(), start.Day(), reportHour, 0, 0, 0, loc)) {
			continue
		}
		if d.LastPeriod != nil && !d.LastPeriod.Before(from) {
			continue
		}
		n, err := s.st.ClaimReportMail(ctx, store.ClaimReportMailParams{WorkspaceID: ws, MemberID: d.MemberID, Cadence: d.Cadence, Period: from, Now: now})
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if n == 0 {
			continue
		}
		p := principal{personID: d.PersonID, workspaceID: ws, memberID: d.MemberID, role: d.Role}
		err = s.sendReportSummary(ctx, p, w, d, from, to, loc)
		if errors.Is(err, errNothingToReport) {
			if err := s.st.ReleaseReportMail(ctx, store.ReleaseReportMailParams{
				PreviousPeriod: &from, PreviousSentAt: d.LastSentAt, WorkspaceID: ws, MemberID: d.MemberID, Period: from,
			}); err != nil {
				errs = append(errs, err)
			}
			continue
		}
		if err != nil {
			errs = append(errs, err)
			if rerr := s.st.ReleaseReportMail(context.WithoutCancel(ctx), store.ReleaseReportMailParams{
				PreviousPeriod: d.LastPeriod, PreviousSentAt: d.LastSentAt, WorkspaceID: ws, MemberID: d.MemberID, Period: from,
			}); rerr != nil {
				errs = append(errs, rerr)
			}
			continue
		}
		sent++
	}
	return sent, errors.Join(errs...)
}

var errNothingToReport = errors.New("none of the subscription's inboxes is still visible")

func (s *Server) sendReportSummary(ctx context.Context, p principal, w store.Workspace, d store.ListReportMailsDueRow, from, to time.Time, loc *time.Location) error {
	if len(d.InboxIds) > 0 {
		seen := false
		for _, id := range d.InboxIds {
			if _, err := visibleInbox(ctx, s.st.Queries, p, id); err == nil {
				seen = true
				break
			} else if !errors.Is(err, errInboxGone) {
				return err
			}
		}
		if !seen {
			return errNothingToReport
		}
	}
	msg, err := s.renderReportSummary(ctx, p, w, d.Cadence, d.InboxIds, from, to, loc.String(), d.Locale)
	if err != nil {
		return err
	}
	msg.To = d.Email
	return s.mailer.Send(ctx, msg)
}
