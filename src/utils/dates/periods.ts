import { pad } from "../utils.ts";
import { endOf, quarter, startOf, weekOfYear } from "./arithmetic.ts";
import { format } from "./format/format.ts";
import { monthName } from "./format/names.ts";
import { eachDay } from "./ranges.ts";
import type { DateInput, DateRange, DateUnit, Period } from "./types.ts";
import { cmpDate, toDate, UNIT_RANK } from "./utils.ts";

export const isPeriod = (x: unknown): x is Period =>
	typeof x === "object" &&
	x !== null &&
	"unit" in x &&
	"key" in x &&
	"start" in x &&
	"end" in x;

export function period(unit: DateUnit, d: DateInput): Period {
	const date = toDate(d);
	let key: string;
	switch (unit) {
		case "day":
			key = date.toString();
			break;
		case "week": {
			const w = weekOfYear(date);
			key = `${pad(w.year, 4)}-W${pad(w.week)}`;
			break;
		}
		case "month":
			key = `${pad(date.year, 4)}-${pad(date.month)}`;
			break;
		case "quarter":
			key = `${pad(date.year, 4)}-Q${quarter(date)}`;
			break;
		case "year":
			key = pad(date.year, 4);
			break;
	}
	return { unit, key, start: startOf(date, unit), end: endOf(date, unit) };
}

export const periodKey = (unit: DateUnit, d: DateInput): string =>
	period(unit, d).key;

export function nextPeriod(p: Period, n = 1): Period {
	switch (p.unit) {
		case "day":
			return period("day", p.start.add({ days: n }));
		case "week":
			return period("week", p.start.add({ weeks: n }));
		case "month":
			return period("month", p.start.add({ months: n }));
		case "quarter":
			return period("quarter", p.start.add({ months: 3 * n }));
		case "year":
			return period("year", p.start.add({ years: n }));
	}
}

export const prevPeriod = (p: Period, n = 1): Period => nextPeriod(p, -n);

export function parentPeriod(p: Period, unit?: DateUnit): Period | null {
	const target =
		unit ??
		(
			{
				day: "month",
				week: "month",
				month: "quarter",
				quarter: "year",
				year: null,
			} as const
		)[p.unit];
	if (!target || UNIT_RANK[target] <= UNIT_RANK[p.unit]) return null;
	return period(
		target,
		p.unit === "week" ? p.start.add({ days: 3 }) : p.start,
	);
}

export function childPeriods(p: Period): Period[] {
	switch (p.unit) {
		case "week":
		case "month":
			return eachDay(p).map(d => period("day", d));
		case "quarter":
		case "year":
			return eachPeriod(p, "month");
		default:
			return [];
	}
}

export function periodLabel(p: Period): string {
	switch (p.unit) {
		case "day":
			return format(p.start, "ddd, MMM D");
		case "week":
			return `Week ${weekOfYear(p.start).week}`;
		case "month":
			return `${monthName(p.start.month, "short")} ${p.start.year}`;
		case "quarter":
			return `Q${quarter(p.start)} ${p.start.year}`;
		case "year":
			return String(p.start.year);
	}
}

export function eachPeriod(r: DateRange, unit: DateUnit): Period[] {
	const out: Period[] = [];
	for (
		let p = period(unit, r.start);
		cmpDate(p.start, r.end) <= 0;
		p = nextPeriod(p)
	)
		out.push(p);
	return out;
}

export const eachWeek = (r: DateRange): Period[] => eachPeriod(r, "week");
export const eachMonth = (r: DateRange): Period[] => eachPeriod(r, "month");
export const eachQuarter = (r: DateRange): Period[] => eachPeriod(r, "quarter");
export const eachYear = (r: DateRange): Period[] => eachPeriod(r, "year");

export function groupByPeriod<T>(
	items: readonly T[],
	key: (t: T) => DateInput,
	unit: DateUnit,
): Map<string, T[]> {
	const out = new Map<string, T[]>();
	for (const it of items) {
		const k = periodKey(unit, key(it));
		const arr = out.get(k);
		if (arr) arr.push(it);
		else out.set(k, [it]);
	}
	return out;
}
