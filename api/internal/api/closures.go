package api

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/productdevbook/yuva/api/internal/oas"
)

const (
	maxClosures          = 100
	maxClosureDays       = 366
	maxYearlyClosureDays = 31

	// closureLeapYear has all 366 days a yearly closure can name.
	closureLeapYear = 2024
)

func validClosures(list []oas.BusinessHoursClosure) error {
	if len(list) > maxClosures {
		return errValidation("business_hours has more than 100 closures")
	}
	for i := range list {
		c := &list[i]
		if c.From.IsZero() || c.To.IsZero() {
			return errValidation(fmt.Sprintf("closures[%d] needs from and to", i))
		}
		from, to := dateOnly(c.From), dateOnly(c.To)
		if to.Before(from) {
			return errValidation(fmt.Sprintf("closures[%d].to must not be before from", i))
		}
		if to.After(from.AddDate(0, 0, maxClosureDays-1)) {
			return errValidation("a closure spans at most 366 days")
		}
		if c.Yearly == nil {
			c.Yearly = new(false)
		}
		if *c.Yearly && to.After(from.AddDate(0, 0, maxYearlyClosureDays-1)) {
			return errValidation("a yearly closure spans at most 31 days")
		}
		if c.Name == nil {
			c.Name = new("")
		}
		*c.Name = strings.TrimSpace(*c.Name)
		if utf8.RuneCountInString(*c.Name) > 100 {
			return errValidation(fmt.Sprintf("closures[%d].name must be at most 100 characters", i))
		}
	}
	return nil
}

// clientBusinessHours is what contacts see: a closure's name is for members.
func clientBusinessHours(h oas.BusinessHours) oas.BusinessHours {
	if h.Closures == nil {
		return h
	}
	list := make([]oas.BusinessHoursClosure, len(*h.Closures))
	for i, c := range *h.Closures {
		c.Name = nil
		list[i] = c
	}
	h.Closures = &list
	return h
}

// closedDays is an inbox's closures as civil days: single ranges as yyyymmdd, yearly ones by month
// and day.
type closedDays struct {
	ranges [][2]int
	yearly [13][32]bool
}

func dayNumber(y int, m time.Month, d int) int { return y*10000 + int(m)*100 + d }

func closedDaysOf(list *[]oas.BusinessHoursClosure) closedDays {
	var out closedDays
	if list == nil {
		return out
	}
	for _, c := range *list {
		from, to := dateOnly(c.From), dateOnly(c.To)
		if c.Yearly == nil || !*c.Yearly {
			out.ranges = append(out.ranges, [2]int{dayNumber(from.Date()), dayNumber(to.Date())})
			continue
		}
		// Walked in a leap year, so a closure typed in another year that spans the end of February
		// closes the 29th too.
		_, m, d := from.Date()
		_, tm, td := to.Date()
		for day := time.Date(closureLeapYear, m, d, 0, 0, 0, 0, time.UTC); ; day = day.AddDate(0, 0, 1) {
			_, m, d := day.Date()
			out.yearly[m][d] = true
			if m == tm && d == td {
				break
			}
		}
	}
	return out
}

func (c closedDays) on(y int, m time.Month, d int) bool {
	if c.yearly[m][d] {
		return true
	}
	n := dayNumber(y, m, d)
	for _, r := range c.ranges {
		if r[0] <= n && n <= r[1] {
			return true
		}
	}
	return false
}

func (c closedDays) none() bool {
	return len(c.ranges) == 0 && c.yearly == [13][32]bool{}
}

func (c closedDays) everyDay() bool {
	for day := time.Date(closureLeapYear, 1, 1, 0, 0, 0, 0, time.UTC); day.Year() == closureLeapYear; day = day.AddDate(0, 0, 1) {
		_, m, d := day.Date()
		if !c.yearly[m][d] {
			return false
		}
	}
	return true
}
