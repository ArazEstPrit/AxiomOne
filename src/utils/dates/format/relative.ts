import { daysBetween } from "../arithmetic.ts";
import { now, today } from "../clock.ts";
import type { DateInput, PlainDateTime, RelativeUnit } from "../types.ts";
import { MS_PER_DAY, toDate, wallMs } from "../utils.ts";
import { format } from "./format.ts";
import { weekdayName } from "./names.ts";

const SPECIAL: Record<RelativeUnit, Record<number, string>> = {
	second: { 0: "now" },
	minute: { 0: "this minute" },
	hour: { 0: "this hour" },
	day: { [-1]: "yesterday", 0: "today", 1: "tomorrow" },
	week: { [-1]: "last week", 0: "this week", 1: "next week" },
	month: { [-1]: "last month", 0: "this month", 1: "next month" },
	year: { [-1]: "last year", 0: "this year", 1: "next year" },
};

/** relativeTime(-1, "day") = "yesterday", relativeTime(3, "week") = "in 3 weeks" */
export function relativeTime(n: number, unit: RelativeUnit): string {
	const special = SPECIAL[unit][n];
	if (special) return special;
	const a = Math.abs(n);
	const label = `${a} ${unit}${a === 1 ? "" : "s"}`;
	return n < 0 ? `${label} ago` : `in ${label}`;
}

export function relativeDate(d: DateInput, ref: DateInput = today()): string {
	const date = toDate(d),
		r = toDate(ref);
	const days = daysBetween(r, date);
	if (Math.abs(days) < 7) return relativeTime(days, "day");
	const months = r.until(date, {
		largestUnit: "months",
		smallestUnit: "months",
	}).months;
	if (Math.abs(days) < 30 || months === 0)
		return relativeTime(Math.trunc(days / 7), "week");
	const years = r.until(date, {
		largestUnit: "years",
		smallestUnit: "years",
	}).years;
	return Math.abs(years) >= 1
		? relativeTime(years, "year")
		: relativeTime(months, "month");
}

const NEAR_DAYS: Record<number, string> = {
	[-1]: "Yesterday",
	0: "Today",
	1: "Tomorrow",
};

export function calendarLabel(d: DateInput, ref: DateInput = today()): string {
	const date = toDate(d),
		r = toDate(ref);
	const days = daysBetween(r, date);
	const near = NEAR_DAYS[days];
	if (near) return near;
	const weekday = weekdayName(date.dayOfWeek, "long");
	if (days < 0 && days >= -6) return `Last ${weekday}`;
	if (days > 0 && days <= 6) return weekday;
	return format(date, date.year === r.year ? "MMM D" : "MMM D, YYYY");
}

export function relativeDateTime(
	d: PlainDateTime,
	ref: PlainDateTime = now(),
): string {
	const diffMs = wallMs(d) - wallMs(ref);
	const abs = Math.abs(diffMs);
	if (abs < 60_000) return relativeTime(Math.trunc(diffMs / 1000), "second");
	if (abs < 3_600_000)
		return relativeTime(Math.trunc(diffMs / 60_000), "minute");
	if (abs < MS_PER_DAY && d.toPlainDate().equals(ref.toPlainDate()))
		return relativeTime(Math.trunc(diffMs / 3_600_000), "hour");
	return relativeDate(d.toPlainDate(), ref.toPlainDate());
}

export function calendarLabelDateTime(
	d: PlainDateTime,
	ref: PlainDateTime = now(),
): string {
	return `${calendarLabel(d.toPlainDate(), ref.toPlainDate())} at ${format(d.toPlainTime(), "short")}`;
}
