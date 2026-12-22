package api

import (
	"bytes"
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/productdevbook/yuva/api/internal/oas"
)

func (s *Server) runReportHours(ctx context.Context, p principal, prm oas.GetReportHoursParams) (oas.ReportHours, error) {
	metrics := []oas.ReportMetric{oas.ReportMetricOpened}
	rq, err := s.reportQuery(ctx, p, oas.GetReportParams{
		From: prm.From, To: prm.To, Timezone: prm.Timezone, Metrics: &metrics, InboxId: prm.InboxId, ProductInboxId: prm.ProductInboxId,
		ChannelKind: prm.ChannelKind, LabelId: prm.LabelId, TeamId: prm.TeamId, MemberId: prm.MemberId, Origin: prm.Origin,
	})
	if err != nil {
		return oas.ReportHours{}, err
	}
	rq.arrivals = true
	rq.arg.Metrics = []string{"opened", reportArrivalMetric}
	rq.arg.Grain, rq.arg.GroupBy, rq.arg.GroupBy2 = "year", "weekday", "hour"
	if err := s.reportTail(ctx, &rq); err != nil {
		return oas.ReportHours{}, err
	}
	rows, err := s.st.ReportRows(ctx, rq.arg)
	if err != nil {
		return oas.ReportHours{}, err
	}
	var sums [7 * 24]*reportAcc
	for i := range sums {
		sums[i] = newReportAcc()
	}
	for _, r := range rows {
		weekday, err1 := strconv.Atoi(r.Grp)
		hour, err2 := strconv.Atoi(r.Grp2)
		if err1 != nil || err2 != nil {
			return oas.ReportHours{}, fmt.Errorf("report hour %q %q", r.Grp, r.Grp2)
		}
		sums[(weekday-1)*24+hour].add(r.Metric, r.Bin, r.N)
	}
	out := oas.ReportHours{
		From: openapi_types.Date{Time: rq.from}, To: openapi_types.Date{Time: rq.to}, Timezone: rq.tz, BuiltUntil: rq.builtUntil,
		Cells: make([]oas.ReportHourCell, len(sums)),
	}
	for i, a := range sums {
		out.Opened += a.counts["opened"]
		out.Cells[i] = oas.ReportHourCell{
			Weekday: int32(i/24 + 1), Hour: int32(i % 24), Opened: a.counts["opened"], FirstReplies: a.counts[reportArrivalMetric],
			FirstReplyMedianSeconds: percentile(a.bins[reportArrivalMetric], 0.5),
		}
	}
	return out, nil
}

func (s *Server) GetReportHours(ctx context.Context, req oas.GetReportHoursRequestObject) (oas.GetReportHoursResponseObject, error) {
	r, err := s.runReportHours(ctx, principalFrom(ctx), req.Params)
	if err != nil {
		return nil, err
	}
	return oas.GetReportHours200JSONResponse(r), nil
}

func (s *Server) ExportReportHours(ctx context.Context, req oas.ExportReportHoursRequestObject) (oas.ExportReportHoursResponseObject, error) {
	r, err := s.runReportHours(ctx, principalFrom(ctx), oas.GetReportHoursParams(req.Params))
	if err != nil {
		return nil, err
	}
	var b bytes.Buffer
	line := func(cells ...string) {
		for i, c := range cells {
			cells[i] = csvCell(c)
		}
		b.WriteString(strings.Join(cells, ",") + "\r\n")
	}
	line("weekday", "hour", "opened", "first_replies", "first_reply_median_seconds")
	for _, c := range r.Cells {
		median := ""
		if c.FirstReplyMedianSeconds != nil {
			median = strconv.FormatInt(*c.FirstReplyMedianSeconds, 10)
		}
		line(strings.ToLower(time.Weekday(c.Weekday%7).String()), strconv.Itoa(int(c.Hour)),
			strconv.FormatInt(c.Opened, 10), strconv.FormatInt(c.FirstReplies, 10), median)
	}
	body := b.Bytes()
	name := `attachment; filename="report-hours-` + r.From.Format(time.DateOnly) + `-` + r.To.Format(time.DateOnly) + `.csv"`
	return oas.ExportReportHours200TextcsvResponse{Body: bytes.NewReader(body), ContentLength: int64(len(body)),
		Headers: oas.ExportReportHours200ResponseHeaders{ContentDisposition: &name}}, nil
}
