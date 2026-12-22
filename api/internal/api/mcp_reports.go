package api

import (
	"context"
	"strings"
	"time"
	"uuid"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/productdevbook/yuva/api/internal/oas"
)

type reportIn struct {
	From        string     `json:"from" jsonschema:"first day, YYYY-MM-DD, in timezone"`
	To          string     `json:"to" jsonschema:"last day included, YYYY-MM-DD; at most 13 months after from"`
	Timezone    string     `json:"timezone,omitempty" jsonschema:"IANA time zone of the days, UTC by default"`
	Granularity string     `json:"granularity,omitempty" jsonschema:"day (the default), week or month"`
	WeekStart   string     `json:"week_start,omitempty" jsonschema:"the first day of a week with granularity week: monday (the default), sunday or saturday"`
	Metrics     []string   `json:"metrics,omitempty" jsonschema:"the metrics to count, all when empty"`
	GroupBy     string     `json:"group_by,omitempty" jsonschema:"break every figure down by one key, or by two different comma-separated keys (inbox,member), of inbox, channel, label, team, member and sla_policy (which needs the sla metric and carries only it)"`
	InboxID     *uuid.UUID `json:"inbox_id,omitempty"`
	ChannelKind string     `json:"channel_kind,omitempty"`
	LabelID     *uuid.UUID `json:"label_id,omitempty"`
	TeamID      *uuid.UUID `json:"team_id,omitempty" jsonschema:"a team from list_teams"`
	MemberID    *uuid.UUID `json:"member_id,omitempty" jsonschema:"a member from list_members"`
	Origin      string     `json:"origin,omitempty" jsonschema:"support: leave out replies to broadcasts, triggered e-mails and outreach (support figures alone); outbound: only those; both when empty"`
}

type mcpTeamReportPeriod struct {
	Start  string           `json:"start" jsonschema:"the period's first day"`
	Values oas.ReportValues `json:"values"`
}

type mcpTeamReportGroup struct {
	Key    string                `json:"key,omitempty" jsonschema:"the inbox, label, team, member or SLA policy id, or the channel kind; empty for figures without one"`
	Key2   string                `json:"key2,omitempty" jsonschema:"the same for the second key of group_by"`
	Totals oas.ReportValues      `json:"totals"`
	Series []mcpTeamReportPeriod `json:"series"`
}

type mcpTeamReport struct {
	From        string                `json:"from"`
	To          string                `json:"to"`
	Timezone    string                `json:"timezone"`
	Granularity string                `json:"granularity"`
	WeekStart   string                `json:"week_start"`
	BuiltUntil  *time.Time            `json:"built_until,omitempty" jsonschema:"the rollups reach this instant; absent while they are first built"`
	Targets     []oas.ReportTarget    `json:"targets" jsonschema:"the team's goals for these figures: times in seconds, shares in per mille"`
	Totals      oas.ReportValues      `json:"totals"`
	Series      []mcpTeamReportPeriod `json:"series"`
	Groups      []mcpTeamReportGroup  `json:"groups,omitempty"`
}

type reportHoursIn struct {
	From        string     `json:"from" jsonschema:"first day, YYYY-MM-DD, in timezone"`
	To          string     `json:"to" jsonschema:"last day included, YYYY-MM-DD; at most 13 months after from"`
	Timezone    string     `json:"timezone,omitempty" jsonschema:"IANA time zone of the days and hours, UTC by default"`
	InboxID     *uuid.UUID `json:"inbox_id,omitempty"`
	ChannelKind string     `json:"channel_kind,omitempty"`
	LabelID     *uuid.UUID `json:"label_id,omitempty"`
	TeamID      *uuid.UUID `json:"team_id,omitempty" jsonschema:"a team from list_teams"`
	MemberID    *uuid.UUID `json:"member_id,omitempty" jsonschema:"a member from list_members: conversations assigned to them, and the first replies they sent"`
	Origin      string     `json:"origin,omitempty" jsonschema:"support: leave out replies to broadcasts, triggered e-mails and outreach; outbound: only those; both when empty"`
}

type mcpReportHours struct {
	From       string               `json:"from"`
	To         string               `json:"to"`
	Timezone   string               `json:"timezone"`
	BuiltUntil *time.Time           `json:"built_until,omitempty" jsonschema:"the rollups reach this instant; absent while they are first built"`
	Opened     int64                `json:"opened" jsonschema:"the sum of the cells"`
	Cells      []oas.ReportHourCell `json:"cells" jsonschema:"weekday 1 is Monday, hour is the local hour that begins then"`
}

func mcpTeamReportSeries(in []oas.ReportPeriod) []mcpTeamReportPeriod {
	out := make([]mcpTeamReportPeriod, len(in))
	for i, p := range in {
		out[i] = mcpTeamReportPeriod{Start: p.Start.String(), Values: p.Values}
	}
	return out
}

var mcpReportTools = []mcpTool{
	defineTool("get_report", "Team report",
		"Counts the team's work in the inboxes you can see per day, week or month of up to 13 months: conversations opened, closed and reopened, replies, first-reply and resolution times (median and p90 seconds), SLA targets met and breached, and ratings; optionally by one or two of inbox, channel kind, label, team, member and SLA policy, and narrowed to one of each; with the targets the team set; origin support leaves out replies to mail the team sent. Maps to GET /v1/reports.",
		readOnly, map[string][]any{
			"granularity": {"day", "week", "month"}, "week_start": {"monday", "sunday", "saturday"},
			"metrics": {"opened", "closed", "reopened", "replies", "first_reply", "resolution", "sla", "ratings"}, "channel_kind": {"email", "chat", "app", "api"},
			"origin": {"support", "outbound"},
		},
		mcpTool{ops: []string{"GetReport"}},
		func(ctx context.Context, c *mcpCall, in reportIn) (mcpTeamReport, error) {
			from, err1 := time.Parse(time.DateOnly, in.From)
			to, err2 := time.Parse(time.DateOnly, in.To)
			if err1 != nil || err2 != nil {
				return mcpTeamReport{}, errValidation("from and to are days, YYYY-MM-DD")
			}
			params := oas.GetReportParams{
				From: openapi_types.Date{Time: from}, To: openapi_types.Date{Time: to},
				Timezone: optString[string](in.Timezone), Granularity: optString[oas.ReportGranularity](in.Granularity),
				WeekStart: optString[oas.ReportWeekStart](in.WeekStart), ChannelKind: optString[oas.ChannelKind](in.ChannelKind),
				InboxId: in.InboxID, LabelId: in.LabelID, TeamId: in.TeamID, MemberId: in.MemberID, Origin: optString[oas.ReportOrigin](in.Origin),
			}
			if in.GroupBy != "" {
				params.ReportGroupByList = &oas.ReportGroupByList{oas.ReportGroupBy(in.GroupBy)}
			}
			if len(in.Metrics) > 0 {
				m := []oas.ReportMetric{oas.ReportMetric(strings.Join(in.Metrics, ","))}
				params.Metrics = &m
			}
			res, err := c.s.GetReport(ctx, oas.GetReportRequestObject{Params: params})
			if err != nil {
				return mcpTeamReport{}, err
			}
			r := oas.Report(res.(oas.GetReport200JSONResponse))
			out := mcpTeamReport{
				From: r.From.String(), To: r.To.String(), Timezone: r.Timezone, Granularity: string(r.Granularity), BuiltUntil: r.BuiltUntil,
				Totals: r.Totals, Series: mcpTeamReportSeries(r.Series), Targets: []oas.ReportTarget{},
			}
			if r.WeekStart != nil {
				out.WeekStart = string(*r.WeekStart)
			}
			if r.Targets != nil {
				out.Targets = *r.Targets
			}
			if r.Groups != nil {
				for _, g := range *r.Groups {
					mg := mcpTeamReportGroup{Totals: g.Totals, Series: mcpTeamReportSeries(g.Series)}
					if g.Key != nil {
						mg.Key = *g.Key
					}
					if g.Key2 != nil {
						mg.Key2 = *g.Key2
					}
					out.Groups = append(out.Groups, mg)
				}
			}
			return out, nil
		}),
	defineTool("get_busiest_hours", "Busiest hours",
		"When conversations arrive in the inboxes you can see, over up to 13 months: for each weekday and local hour (168 cells, Monday 00:00 first) the conversations opened, and how many of those whose contact first wrote in that hour a member answered, with the median seconds they waited. The first replies count at the hour the contact wrote, unlike get_report, which counts them when the reply was sent. Narrowed by the same filters as get_report. Maps to GET /v1/reports/hours.",
		readOnly, map[string][]any{"channel_kind": {"email", "chat", "app", "api"}, "origin": {"support", "outbound"}},
		mcpTool{ops: []string{"GetReportHours"}},
		func(ctx context.Context, c *mcpCall, in reportHoursIn) (mcpReportHours, error) {
			from, err1 := time.Parse(time.DateOnly, in.From)
			to, err2 := time.Parse(time.DateOnly, in.To)
			if err1 != nil || err2 != nil {
				return mcpReportHours{}, errValidation("from and to are days, YYYY-MM-DD")
			}
			res, err := c.s.GetReportHours(ctx, oas.GetReportHoursRequestObject{Params: oas.GetReportHoursParams{
				From: openapi_types.Date{Time: from}, To: openapi_types.Date{Time: to}, Timezone: optString[string](in.Timezone),
				ChannelKind: optString[oas.ChannelKind](in.ChannelKind), InboxId: in.InboxID, LabelId: in.LabelID, TeamId: in.TeamID,
				MemberId: in.MemberID, Origin: optString[oas.ReportOrigin](in.Origin),
			}})
			if err != nil {
				return mcpReportHours{}, err
			}
			r := oas.ReportHours(res.(oas.GetReportHours200JSONResponse))
			return mcpReportHours{
				From: r.From.String(), To: r.To.String(), Timezone: r.Timezone, BuiltUntil: r.BuiltUntil, Opened: r.Opened, Cells: r.Cells,
			}, nil
		}),
}
