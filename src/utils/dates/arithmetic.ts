import { mod } from "../utils.ts";
import { now, today } from "./clock.ts";
import {
	InvalidOrdinalError,
	NoSuchWeekdayError,
	NoSuchWeekError,
} from "./errors.ts";
import { period } from "./periods.ts";
import { eachDay } from "./ranges.ts";
import type {
	DateInput,
	DateUnit,
	PlainDate,
	PlainDateTime,
	TimeUnit,
	Weekday,
} from "./types.ts";
import {
	assertWeekday,
	cmpDate,
	cmpDateTime,
	END_OF_DAY,
	isTimeUnit,
	MS_PER_DAY,
	toDate,
	wallMs,
	WEEKEND_FIRST,
	WEEKEND_LAST,
} from "./utils.ts";

const PLURAL = {
	hour: "hours",
	minute: "minutes",
	second: "seconds",
	millisecond: "milliseconds",
} as const;

export const quarter = (d: DateInput): 1 | 2 | 3 | 4 =>
	Math.ceil(toDate(d).month / 3) as 1 | 2 | 3 | 4;

export const daysBetween = (a: PlainDate, b: PlainDate): number =>
	a.until(b, { largestUnit: "days" }).days;

export function startOf(d: PlainDate, unit: DateUnit): PlainDate;
export function startOf(
	d: PlainDateTime,
	unit: DateUnit | TimeUnit,
): PlainDateTime;
export function startOf(
	d: PlainDate | PlainDateTime,
	unit: DateUnit | TimeUnit,
): PlainDate | PlainDateTime {
	if (d instanceof Temporal.PlainDateTime) {
		if (isTimeUnit(unit))
			return d.round({ smallestUnit: unit, roundingMode: "floor" });
		return startOf(d.toPlainDate(), unit).toPlainDateTime();
	}
	switch (unit) {
		case "year":
			return d.with({ month: 1, day: 1 });
		case "quarter":
			return d.with({ month: (quarter(d) - 1) * 3 + 1, day: 1 });
		case "month":
			return d.with({ day: 1 });
		case "week":
			return d.subtract({ days: d.dayOfWeek - 1 });
		default:
			return d;
	}
}

/**
 * On a PlainDate: the last day of the unit
 * On a PlainDateTime: the last nanosecond of the unit
 */
export function endOf(d: PlainDate, unit: DateUnit): PlainDate;
export function endOf(
	d: PlainDateTime,
	unit: DateUnit | TimeUnit,
): PlainDateTime;
export function endOf(
	d: PlainDate | PlainDateTime,
	unit: DateUnit | TimeUnit,
): PlainDate | PlainDateTime {
	if (d instanceof Temporal.PlainDateTime) {
		if (isTimeUnit(unit))
			return d
				.round({ smallestUnit: unit, roundingMode: "floor" })
				.add({ [PLURAL[unit]]: 1 })
				.subtract({ nanoseconds: 1 });
		return endOf(d.toPlainDate(), unit).toPlainDateTime(END_OF_DAY);
	}
	switch (unit) {
		case "year":
			return d.with({ month: 12, day: 31 });
		case "quarter": {
			const m = d.with({ month: quarter(d) * 3, day: 1 });
			return m.with({ day: m.daysInMonth });
		}
		case "month":
			return d.with({ day: d.daysInMonth });
		case "week":
			return startOf(d, "week").add({ days: 6 });
		default:
			return d;
	}
}

/** Number of ISO weeks (52 or 53) in an ISO week-year */
export const weeksInYear = (year: number): number =>
	// 28 December always falls in the last ISO week of its year
	Temporal.PlainDate.from({ year, month: 12, day: 28 }).weekOfYear!;

/** ISO week number and ISO week-year (which can differ from the calendar year) */
export function weekOfYear(d: DateInput): { year: number; week: number } {
	const date = toDate(d);
	return { year: date.yearOfWeek!, week: date.weekOfYear! };
}

/** The Monday of ISO week 1 of the given ISO week-year */
export const weekYearStart = (year: number): PlainDate => fromISOWeek(year, 1);

/** Week of the month. days before the first Monday are week 1 */
export function weekOfMonth(d: DateInput): number {
	const date = toDate(d);
	const offset = date.with({ day: 1 }).dayOfWeek - 1;
	return Math.floor((date.day - 1 + offset) / 7) + 1;
}

export function fromISOWeek(
	isoYear: number,
	week: number,
	weekday: Weekday = 1,
): PlainDate {
	assertWeekday(weekday);
	const weeks = weeksInYear(isoYear);
	if (!Number.isInteger(week) || week < 1 || week > weeks)
		throw new NoSuchWeekError(isoYear, week, weeks);
	const jan4 = Temporal.PlainDate.from({ year: isoYear, month: 1, day: 4 });
	const week1Monday = jan4.subtract({ days: jan4.dayOfWeek - 1 });
	return week1Monday.add({ weeks: week - 1, days: weekday - 1 });
}

function stepToWeekday(
	d: DateInput,
	weekday: Weekday,
	dir: 1 | -1,
	inclusive: boolean,
): PlainDate {
	assertWeekday(weekday);
	const date = toDate(d);
	let n = mod((weekday - date.dayOfWeek) * dir, 7);
	if (n === 0 && !inclusive) n = 7;
	return date.add({ days: n * dir });
}

export const nextWeekday = (
	d: DateInput,
	weekday: Weekday,
	opts?: { inclusive?: boolean },
): PlainDate => stepToWeekday(d, weekday, 1, !!opts?.inclusive);

export const prevWeekday = (
	d: DateInput,
	weekday: Weekday,
	opts?: { inclusive?: boolean },
): PlainDate => stepToWeekday(d, weekday, -1, !!opts?.inclusive);

/** n > 0 counts from the start of the unit, n < 0 from the end */
export function nthWeekday(
	d: DateInput,
	weekday: Weekday,
	n: number,
	unit: "month" | "year" = "month",
): PlainDate {
	if (!Number.isInteger(n) || n === 0) throw new InvalidOrdinalError(n);
	assertWeekday(weekday);
	const date = toDate(d);
	const start = startOf(date, unit),
		end = endOf(date, unit);
	const r =
		n > 0
			? nextWeekday(start, weekday, { inclusive: true }).add({
					weeks: n - 1,
				})
			: prevWeekday(end, weekday, { inclusive: true }).subtract({
					weeks: -n - 1,
				});
	if (cmpDate(r, start) < 0 || cmpDate(r, end) > 0)
		throw new NoSuchWeekdayError(date.toString(), weekday, n, unit);
	return r;
}

export function isSame(a: DateInput, b: DateInput, unit: DateUnit): boolean {
	return startOf(toDate(a), unit).equals(startOf(toDate(b), unit));
}

export function diff(a: DateInput, b: DateInput, unit: DateUnit): number {
	const x = toDate(a),
		y = toDate(b);
	switch (unit) {
		case "year":
			return x.until(y, { largestUnit: "years", smallestUnit: "years" })
				.years;
		case "quarter":
			return Math.trunc(
				x.until(y, { largestUnit: "months", smallestUnit: "months" })
					.months / 3,
			);
		case "month":
			return x.until(y, { largestUnit: "months", smallestUnit: "months" })
				.months;
		case "week":
			return x.until(y, { largestUnit: "weeks", smallestUnit: "weeks" })
				.weeks;
		default:
			return daysBetween(x, y);
	}
}

/** Fraction (0..1) */
export function progress(d: PlainDate | PlainDateTime, unit: DateUnit): number {
	const dt = d instanceof Temporal.PlainDateTime ? d : d.toPlainDateTime();
	const date = dt.toPlainDate();
	const start = startOf(date, unit);
	const len = daysBetween(start, endOf(date, unit)) + 1;
	return (wallMs(dt) - wallMs(start.toPlainDateTime())) / (len * MS_PER_DAY);
}

export const isToday = (d: DateInput): boolean => toDate(d).equals(today());

export function isPast(d: DateInput): boolean {
	if (d instanceof Temporal.PlainDateTime) return cmpDateTime(d, now()) < 0;
	return cmpDate(toDate(d), today()) < 0;
}

export function isFuture(d: DateInput): boolean {
	if (d instanceof Temporal.PlainDateTime) return cmpDateTime(d, now()) > 0;
	return cmpDate(toDate(d), today()) > 0;
}

export const isBefore = (a: DateInput, b: DateInput): boolean =>
	cmpDate(toDate(a), toDate(b)) < 0;

export const isAfter = (a: DateInput, b: DateInput): boolean =>
	cmpDate(toDate(a), toDate(b)) > 0;

export function isBetween(
	d: DateInput,
	start: DateInput,
	end: DateInput,
	opts?: { inclusive?: boolean },
): boolean {
	const x = toDate(d),
		lo = cmpDate(x, toDate(start)),
		hi = cmpDate(x, toDate(end));
	return opts?.inclusive === false ? lo > 0 && hi < 0 : lo >= 0 && hi <= 0;
}

export function minDate(first: DateInput, ...rest: DateInput[]): PlainDate {
	return rest
		.map(toDate)
		.reduce((a, b) => (cmpDate(b, a) < 0 ? b : a), toDate(first));
}

export function maxDate(first: DateInput, ...rest: DateInput[]): PlainDate {
	return rest
		.map(toDate)
		.reduce((a, b) => (cmpDate(b, a) > 0 ? b : a), toDate(first));
}

export function clampDate(
	d: DateInput,
	lo: DateInput,
	hi: DateInput,
): PlainDate {
	return minDate(maxDate(d, lo), hi);
}

export const isWeekend = (d: DateInput): boolean => {
	const dow = toDate(d).dayOfWeek;
	return dow >= WEEKEND_FIRST && dow <= WEEKEND_LAST;
};
export const isWorkday = (d: DateInput): boolean => !isWeekend(d);

export const weekDays = (d: DateInput): PlainDate[] =>
	eachDay(period("week", d));
