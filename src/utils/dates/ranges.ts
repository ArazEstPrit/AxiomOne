import { daysBetween, endOf, startOf } from "./arithmetic.ts";
import {
	InvalidDayCountError,
	NonPositiveStepError,
	RangeEndBeforeStartError,
	UnsupportedRangeKindError,
} from "./errors.ts";
import { toDuration } from "./parse/duration.ts";
import type {
	AnyRange,
	DateInput,
	DateRange,
	DateTimeRange,
	DateUnit,
	DurationInput,
	PlainDate,
	PlainDateTime,
	PlainTime,
	TimeRange,
} from "./types.ts";
import {
	cmpDate,
	cmpDateTime,
	cmpTime,
	MIDNIGHT,
	MS_PER_DAY,
	msOfDay,
	scaleDuration,
	toDate,
	toDateTime,
	wallMs,
	toTime,
} from "./utils.ts";

const isRange = (x: unknown): x is AnyRange =>
	typeof x === "object" && x !== null && "start" in x && "end" in x;

const kind = (r: AnyRange): "date" | "datetime" | "time" =>
	r.start instanceof Temporal.PlainDate
		? "date"
		: r.start instanceof Temporal.PlainDateTime
			? "datetime"
			: "time";

/** Inclusive on both ends. Throws RangeEndBeforeStartError if end < start */
export function dateRange(start: DateInput, end: DateInput): DateRange {
	const s = toDate(start),
		e = toDate(end);
	if (cmpDate(e, s) < 0)
		throw new RangeEndBeforeStartError(String(s), String(e));
	return { start: s, end: e };
}

export function dateRangeOfDays(start: DateInput, n: number): DateRange {
	if (!Number.isInteger(n) || n < 1) throw new InvalidDayCountError(n);
	const s = toDate(start);
	return { start: s, end: s.add({ days: n - 1 }) };
}

/** Half-open [start, end) */
export function dateTimeRange(
	start: PlainDateTime | string,
	end: PlainDateTime | string,
): DateTimeRange {
	const s = toDateTime(start),
		e = toDateTime(end);
	if (cmpDateTime(e, s) < 0)
		throw new RangeEndBeforeStartError(String(s), String(e));
	return { start: s, end: e };
}

export const dateTimeRangeFromDuration = (
	start: PlainDateTime | string,
	d: DurationInput,
): DateTimeRange => {
	const s = toDateTime(start);
	return dateTimeRange(s, s.add(toDuration(d)));
};

/** Half-open [start, end); end < start wraps past midnight */
export const timeRange = (
	start: PlainTime | string,
	end: PlainTime | string,
): TimeRange => ({ start: toTime(start), end: toTime(end) });

const segments = (r: TimeRange): Array<[number, number]> => {
	const s = msOfDay(r.start),
		e = msOfDay(r.end);
	return s <= e
		? [[s, e]]
		: [
				[s, MS_PER_DAY],
				[0, e],
			];
};

const dtMs = (r: DateTimeRange): [number, number] => [
	wallMs(r.start),
	wallMs(r.end),
];

/** True for a zero-length DateTimeRange/TimeRange. DateRanges are never empty, since the minimum range is one day */
export function isEmpty(r: AnyRange): boolean {
	switch (kind(r)) {
		case "date":
			return false;
		case "datetime":
			return (
				cmpDateTime(
					(r as DateTimeRange).start,
					(r as DateTimeRange).end,
				) >= 0
			);
		default:
			return (r as TimeRange).start.equals((r as TimeRange).end);
	}
}

export function contains(r: DateRange, x: DateInput | DateRange): boolean;
export function contains(
	r: DateTimeRange,
	x: PlainDateTime | DateTimeRange,
): boolean;
export function contains(r: TimeRange, x: PlainTime): boolean;
export function contains(r: AnyRange, x: unknown): boolean {
	switch (kind(r)) {
		case "date": {
			const R = r as DateRange;
			if (isRange(x)) {
				const X = x as DateRange;
				return (
					cmpDate(X.start, R.start) >= 0 && cmpDate(X.end, R.end) <= 0
				);
			}
			const d = toDate(x as DateInput);
			return cmpDate(d, R.start) >= 0 && cmpDate(d, R.end) <= 0;
		}
		case "datetime": {
			const [s, e] = dtMs(r as DateTimeRange);
			if (isRange(x)) {
				const [xs, xe] = dtMs(x as DateTimeRange);
				return xs >= s && xe <= e;
			}
			const m = wallMs(x as PlainDateTime);
			return m >= s && m < e;
		}
		default: {
			const t = msOfDay(x as PlainTime);
			return segments(r as TimeRange).some(([a, b]) => t >= a && t < b);
		}
	}
}

export function overlaps(a: DateRange, b: DateRange): boolean;
export function overlaps(a: DateTimeRange, b: DateTimeRange): boolean;
export function overlaps(a: TimeRange, b: TimeRange): boolean;
export function overlaps(a: AnyRange, b: AnyRange): boolean {
	switch (kind(a)) {
		case "date":
			return (
				cmpDate((a as DateRange).start, (b as DateRange).end) <= 0 &&
				cmpDate((b as DateRange).start, (a as DateRange).end) <= 0
			);
		case "datetime": {
			const [as, ae] = dtMs(a as DateTimeRange),
				[bs, be] = dtMs(b as DateTimeRange);
			return as < be && bs < ae;
		}
		default: {
			const sb = segments(b as TimeRange);
			return segments(a as TimeRange).some(([s1, e1]) =>
				sb.some(([s2, e2]) => s1 < e2 && s2 < e1 && s1 < e1 && s2 < e2),
			);
		}
	}
}

/** True when one range ends exactly where/the day before the other starts */
export function adjacent(a: DateRange, b: DateRange): boolean;
export function adjacent(a: DateTimeRange, b: DateTimeRange): boolean;
export function adjacent(a: TimeRange, b: TimeRange): boolean;
export function adjacent(a: AnyRange, b: AnyRange): boolean {
	if (kind(a) === "date") {
		const A = a as DateRange,
			B = b as DateRange;
		return (
			A.end.add({ days: 1 }).equals(B.start) ||
			B.end.add({ days: 1 }).equals(A.start)
		);
	}
	const A = a as DateTimeRange | TimeRange,
		B = b as DateTimeRange | TimeRange;
	const eq = (x: unknown, y: unknown): boolean =>
		(x as { equals(o: unknown): boolean }).equals(y);
	return eq(A.end, B.start) || eq(B.end, A.start);
}

function refuseTimeRange(operation: string, r: AnyRange): void {
	if (kind(r) === "time")
		throw new UnsupportedRangeKindError(operation, "time-of-day");
}

export function intersect(a: DateRange, b: DateRange): DateRange | null;
export function intersect(
	a: DateTimeRange,
	b: DateTimeRange,
): DateTimeRange | null;
export function intersect(
	a: DateRange | DateTimeRange,
	b: DateRange | DateTimeRange,
): DateRange | DateTimeRange | null {
	refuseTimeRange("intersect", a);
	if (!overlaps(a as DateRange, b as DateRange)) return null;
	const cmp = (kind(a) === "date" ? cmpDate : cmpDateTime) as (
		x: unknown,
		y: unknown,
	) => number;
	return {
		start: cmp(a.start, b.start) >= 0 ? a.start : b.start,
		end: cmp(a.end, b.end) <= 0 ? a.end : b.end,
	} as DateRange;
}

export function union(a: DateRange, b: DateRange): DateRange | null;
export function union(a: DateTimeRange, b: DateTimeRange): DateTimeRange | null;
export function union(
	a: DateRange | DateTimeRange,
	b: DateRange | DateTimeRange,
): DateRange | DateTimeRange | null {
	refuseTimeRange("union", a);
	if (
		!overlaps(a as DateRange, b as DateRange) &&
		!adjacent(a as DateRange, b as DateRange)
	)
		return null;
	const cmp = (kind(a) === "date" ? cmpDate : cmpDateTime) as (
		x: unknown,
		y: unknown,
	) => number;
	return {
		start: cmp(a.start, b.start) <= 0 ? a.start : b.start,
		end: cmp(a.end, b.end) >= 0 ? a.end : b.end,
	} as DateRange;
}

/** Sorts and coalesces overlapping or adjacent ranges */
export function mergeRanges(rs: readonly DateRange[]): DateRange[];
export function mergeRanges(rs: readonly DateTimeRange[]): DateTimeRange[];
export function mergeRanges(
	rs: readonly (DateRange | DateTimeRange)[],
): (DateRange | DateTimeRange)[] {
	if (!rs.length) return [];
	const cmp = (kind(rs[0]!) === "date" ? cmpDate : cmpDateTime) as (
		x: unknown,
		y: unknown,
	) => number;
	const sorted = [...rs].sort((a, b) => cmp(a.start, b.start));
	const out: (DateRange | DateTimeRange)[] = [sorted[0]!];
	for (const r of sorted.slice(1)) {
		const merged = union(out[out.length - 1] as DateRange, r as DateRange);
		if (merged) out[out.length - 1] = merged;
		else out.push(r);
	}
	return out;
}

export function gaps(
	busy: readonly DateTimeRange[],
	within: DateTimeRange,
): DateTimeRange[] {
	const out: DateTimeRange[] = [];
	let cur = within.start;
	for (const r of mergeRanges(busy)) {
		if (cmpDateTime(r.end, cur) <= 0) continue;
		if (cmpDateTime(r.start, within.end) >= 0) break;
		if (cmpDateTime(r.start, cur) > 0)
			out.push({ start: cur, end: r.start });
		cur = r.end;
	}
	if (cmpDateTime(cur, within.end) < 0)
		out.push({ start: cur, end: within.end });
	return out;
}

export function shift(r: DateRange, d: DurationInput): DateRange;
export function shift(r: DateTimeRange, d: DurationInput): DateTimeRange;
export function shift(
	r: DateRange | DateTimeRange,
	d: DurationInput,
): DateRange | DateTimeRange {
	const D = toDuration(d);
	return {
		start: (r.start as PlainDate).add(D),
		end: (r.end as PlainDate).add(D),
	} as DateRange;
}

export function rangeDuration(r: DateTimeRange | TimeRange): Temporal.Duration {
	const ms =
		kind(r) === "datetime"
			? wallMs((r as DateTimeRange).end) -
				wallMs((r as DateTimeRange).start)
			: segments(r as TimeRange).reduce((t, [a, b]) => t + (b - a), 0);
	return Temporal.Duration.from({ milliseconds: ms }).round({
		largestUnit: "hours",
	});
}

export const rangeDays = (r: DateRange): number =>
	daysBetween(r.start, r.end) + 1;

export function eachDay(r: DateRange): PlainDate[] {
	const out: PlainDate[] = [];
	for (let d = r.start; cmpDate(d, r.end) <= 0; d = d.add({ days: 1 }))
		out.push(d);
	return out;
}

export function* stepRange(
	r: DateRange,
	step: DurationInput,
): Generator<PlainDate> {
	const s = toDuration(step);
	// A time-only step adds 0 days to a PlainDate and would loop forever
	if (s.sign <= 0 || cmpDate(r.start.add(s), r.start) <= 0)
		throw new NonPositiveStepError(s.toString());
	for (let i = 0; ; i++) {
		const cur = r.start.add(scaleDuration(s, i));
		if (cmpDate(cur, r.end) > 0) return;
		yield cur;
	}
}

export function splitRange(r: DateRange, unit: DateUnit): DateRange[] {
	const out: DateRange[] = [];
	let cur = r.start;
	while (cmpDate(cur, r.end) <= 0) {
		const e = endOf(cur, unit);
		out.push({ start: cur, end: cmpDate(e, r.end) > 0 ? r.end : e });
		cur = e.add({ days: 1 });
	}
	return out;
}

export const expandRange = (r: DateRange, unit: DateUnit): DateRange => ({
	start: startOf(r.start, unit),
	end: endOf(r.end, unit),
});

export function splitByDay(r: DateTimeRange): DateTimeRange[] {
	if (r.start.equals(r.end)) return [r];
	const out: DateTimeRange[] = [];
	let cur = r.start;
	while (cmpDateTime(cur, r.end) < 0) {
		const nextMidnight = cur
			.toPlainDate()
			.add({ days: 1 })
			.toPlainDateTime();
		const segEnd =
			cmpDateTime(nextMidnight, r.end) < 0 ? nextMidnight : r.end;
		out.push({ start: cur, end: segEnd });
		cur = segEnd;
	}
	return out;
}

/** A half-open range ending exactly at midnight does not include that last day */
export function toDateRange(r: DateTimeRange): DateRange {
	const endsAtMidnight =
		r.end.toPlainTime().equals(MIDNIGHT) && cmpDateTime(r.end, r.start) > 0;
	return {
		start: r.start.toPlainDate(),
		end: endsAtMidnight
			? r.end.toPlainDate().subtract({ days: 1 })
			: r.end.toPlainDate(),
	};
}

export const crossesMidnight = (r: TimeRange): boolean =>
	cmpTime(r.end, r.start) < 0;
