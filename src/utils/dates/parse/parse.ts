import { escapeRegExp, lower } from "../../utils.ts";
import { today } from "../clock.ts";
import {
	InputFormatMismatchError,
	InvalidDateFieldsError,
	InvalidHour12Error,
	InvalidRangeEndpointError,
	InvalidTimeFieldsError,
	MalformedRangeTextError,
	MissingDateFieldsError,
	MissingTimeFieldsError,
	NoSuchWeekError,
	PeriodKeyDateError,
	PeriodKeySyntaxError,
	PeriodKeyWeekError,
	UnparsableTokenError,
} from "../errors.ts";
import { fromISOWeek } from "../arithmetic.ts";
import { tokenRegExp } from "../format/format.ts";
import { MONTHS, WEEKDAYS } from "../format/names.ts";
import { period } from "../periods.ts";
import { dateRange, dateTimeRange, timeRange } from "../ranges.ts";
import type {
	DateRange,
	DateTimeRange,
	Period,
	PlainDate,
	PlainDateTime,
	PlainTime,
	TimeRange,
	Weekday,
} from "../types.ts";
import { safeDate, toDate, toDateTime, toTime } from "../utils.ts";
import type { CompiledFormat, ParseFields, TokenParser } from "./types.ts";

const MONTH_LOOKUP = new Map<string, number>(
	[...MONTHS.long, ...MONTHS.short].map((n, i) => [lower(n), (i % 12) + 1]),
);
const MONTH_ALT = [...MONTHS.long, ...MONTHS.short]
	.sort((a, b) => b.length - a.length)
	.join("|");
const DAY_ALT = [
	...WEEKDAYS.long,
	...WEEKDAYS.short,
	...WEEKDAYS.short.map(s => s.slice(0, 2)), // for the "dd" token
]
	.sort((a, b) => b.length - a.length)
	.join("|");

/**
 * Tokens `format()` can print but parsing does not support: W, WW, GGGG
 * (an ISO week needs a weekday too; use `fromISOWeek()` or `parsePeriod()`)
 * If both a month and a day-of-year token are present, the month/day win
 */
const TOKEN_PARSERS: Record<string, TokenParser> = {
	YYYY: { pattern: "[+-]?\\d{4,6}", apply: (f, v) => (f.year = parseInt(v)) },
	YY: {
		pattern: "\\d{2}",
		apply: (f, v) =>
			(f.year =
				parseInt(v) > 68 ? 1900 + parseInt(v) : 2000 + parseInt(v)),
	},
	Q: { pattern: "[1-4]", apply: (f, v) => (f.quarter = parseInt(v)) },
	MMMM: {
		pattern: MONTH_ALT,
		apply: (f, v) => (f.month = MONTH_LOOKUP.get(lower(v))!),
	},
	MMM: {
		pattern: MONTH_ALT,
		apply: (f, v) => (f.month = MONTH_LOOKUP.get(lower(v))!),
	},
	MM: { pattern: "\\d{2}", apply: (f, v) => (f.month = parseInt(v)) },
	M: { pattern: "\\d{1,2}", apply: (f, v) => (f.month = parseInt(v)) },
	DDDD: { pattern: "\\d{3}", apply: (f, v) => (f.dayOfYear = parseInt(v)) },
	DDD: { pattern: "\\d{1,3}", apply: (f, v) => (f.dayOfYear = parseInt(v)) },
	DD: { pattern: "\\d{2}", apply: (f, v) => (f.day = parseInt(v)) },
	D: { pattern: "\\d{1,2}", apply: (f, v) => (f.day = parseInt(v)) },
	Do: {
		pattern: "\\d{1,2}(?:st|nd|rd|th)?",
		apply: (f, v) => (f.day = parseInt(v)),
	},
	dddd: { pattern: DAY_ALT },
	ddd: { pattern: DAY_ALT },
	dd: { pattern: DAY_ALT },
	d: { pattern: "\\d" },
	E: { pattern: "\\d" },
	HH: { pattern: "\\d{2}", apply: (f, v) => (f.hour = parseInt(v)) },
	H: { pattern: "\\d{1,2}", apply: (f, v) => (f.hour = parseInt(v)) },
	hh: { pattern: "\\d{2}", apply: (f, v) => (f.hour = parseInt(v)) },
	h: { pattern: "\\d{1,2}", apply: (f, v) => (f.hour = parseInt(v)) },
	mm: { pattern: "\\d{2}", apply: (f, v) => (f.minute = parseInt(v)) },
	m: { pattern: "\\d{1,2}", apply: (f, v) => (f.minute = parseInt(v)) },
	ss: { pattern: "\\d{2}", apply: (f, v) => (f.second = parseInt(v)) },
	s: { pattern: "\\d{1,2}", apply: (f, v) => (f.second = parseInt(v)) },
	SSS: { pattern: "\\d{3}", apply: (f, v) => (f.millisecond = parseInt(v)) },
	SS: {
		pattern: "\\d{2}",
		apply: (f, v) => (f.millisecond = parseInt(v) * 10),
	},
	S: { pattern: "\\d", apply: (f, v) => (f.millisecond = parseInt(v) * 100) },
	A: {
		pattern: "[ap]\\.?m\\.?",
		apply: (f, v) => (f.pm = lower(v).startsWith("p")),
	},
	a: {
		pattern: "[ap]\\.?m\\.?",
		apply: (f, v) => (f.pm = lower(v).startsWith("p")),
	},
};

const compiled = new Map<string, CompiledFormat>();

function compile(fmt: string): CompiledFormat {
	const hit = compiled.get(fmt);
	if (hit) return hit;
	let src = "";
	let last = 0;
	const captured: string[] = [];
	for (const m of fmt.matchAll(tokenRegExp())) {
		const tok = m[0];
		src += escapeRegExp(fmt.slice(last, m.index!));
		last = m.index! + tok.length;
		if (tok.startsWith("[")) {
			src += escapeRegExp(tok.slice(1, -1));
			continue;
		}
		const parser = TOKEN_PARSERS[tok];
		if (!parser) throw new UnparsableTokenError(tok, fmt);
		if (parser.apply) {
			src += `(${parser.pattern})`;
			captured.push(tok);
		} else src += `(?:${parser.pattern})`;
	}
	src += escapeRegExp(fmt.slice(last));
	const out = { regex: new RegExp(`^\\s*${src}\\s*$`, "i"), captured };
	compiled.set(fmt, out);
	return out;
}

function parseFields(input: string, fmt: string): ParseFields {
	const { regex, captured } = compile(fmt);
	const match = regex.exec(input);
	if (!match) throw new InputFormatMismatchError(input, fmt);
	const f: ParseFields = {};
	captured.forEach((tok, i) => TOKEN_PARSERS[tok]!.apply!(f, match[i + 1]!));
	if (f.pm !== undefined && f.hour !== undefined) {
		if (f.hour < 1 || f.hour > 12)
			throw new InvalidHour12Error(input, f.hour);
		f.hour = (f.hour % 12) + (f.pm ? 12 : 0);
	}
	return f;
}

function dateOf(
	f: ParseFields,
	input: string,
	fmt: string,
	defaultYear: number,
): PlainDate {
	if (
		f.year === undefined &&
		f.quarter === undefined &&
		f.month === undefined &&
		f.day === undefined &&
		f.dayOfYear === undefined
	)
		throw new MissingDateFieldsError(fmt);
	const year = f.year ?? defaultYear;
	if (
		f.dayOfYear !== undefined &&
		f.month === undefined &&
		f.day === undefined
	) {
		const jan1 = Temporal.PlainDate.from({ year, month: 1, day: 1 });
		if (f.dayOfYear < 1 || f.dayOfYear > jan1.daysInYear)
			throw new InvalidDateFieldsError(input, fmt, year, 1, f.dayOfYear);
		return jan1.add({ days: f.dayOfYear - 1 });
	}
	const month =
		f.month ?? (f.quarter !== undefined ? (f.quarter - 1) * 3 + 1 : 1);
	const day = f.day ?? 1;
	const d = safeDate(year, month, day);
	if (!d) throw new InvalidDateFieldsError(input, fmt, year, month, day);
	return d;
}

function timeOf(f: ParseFields, input: string, fmt: string): PlainTime {
	if (
		f.hour === undefined &&
		f.minute === undefined &&
		f.second === undefined &&
		f.millisecond === undefined
	)
		throw new MissingTimeFieldsError(fmt);
	try {
		return Temporal.PlainTime.from(
			{
				hour: f.hour ?? 0,
				minute: f.minute ?? 0,
				second: f.second ?? 0,
				millisecond: f.millisecond ?? 0,
			},
			{ overflow: "reject" },
		);
	} catch (cause) {
		throw new InvalidTimeFieldsError(input, fmt, { cause });
	}
}

export function parseDate(
	str: string,
	fmt: string,
	defaultYear = today().year,
): PlainDate {
	return dateOf(parseFields(str, fmt), str, fmt, defaultYear);
}

export function parseTime(str: string, fmt: string): PlainTime {
	return timeOf(parseFields(str, fmt), str, fmt);
}

export function parseDateTime(
	str: string,
	fmt: string,
	defaultYear = today().year,
): PlainDateTime {
	const f = parseFields(str, fmt);
	return dateOf(f, str, fmt, defaultYear).toPlainDateTime(
		timeOf(f, str, fmt),
	);
}

const WEEKDAY_WORDS = WEEKDAYS.long.map(lower);
const MONTH_WORDS = MONTHS.long.map(lower);

/** must be at least 2 letters */
export function parseWeekday(v: unknown): Weekday | null {
	if (typeof v === "number")
		return Number.isInteger(v) && v >= 1 && v <= 7 ? (v as Weekday) : null;
	if (typeof v === "string") {
		const t = lower(v.trim()).replace(/\.$/, "");
		if (t.length < 2) return null;
		const i = WEEKDAY_WORDS.findIndex(w => w.startsWith(t));
		return i < 0 ? null : ((i + 1) as Weekday);
	}
	return null;
}

/** "mar", "March", "sept." (at least 3 letters). */
export function parseMonthWord(v: string): number | null {
	const t = lower(v.trim());
	if (t.length < 3) return null;
	const i = MONTH_WORDS.findIndex(m => m.startsWith(t));
	return i < 0 ? null : i + 1;
}

/** "9", "9am", "9:30 pm", "21:05:10", "noon", "midnight". Null if not a time. */
export function parseTimeLoose(phrase: string | undefined): PlainTime | null {
	if (!phrase) return null;
	const s = phrase.trim().toLowerCase();
	if (s === "noon") return Temporal.PlainTime.from("12:00");
	if (s === "midnight") return Temporal.PlainTime.from("00:00");
	const m = /^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*(?:([ap])\.?m\.?)?$/.exec(
		s,
	);
	if (!m) return null;
	let h = Number(m[1]);
	if (m[4]) {
		if (h < 1 || h > 12) return null;
		h = (h % 12) + (m[4] === "p" ? 12 : 0);
	}
	try {
		return Temporal.PlainTime.from(
			{ hour: h, minute: Number(m[2] ?? 0), second: Number(m[3] ?? 0) },
			{ overflow: "reject" },
		);
	} catch {
		return null;
	}
}

function splitRangeText(text: string): [string, string] {
	const parts = text.split("/");
	if (parts.length !== 2 || !parts[0] || !parts[1])
		throw new MalformedRangeTextError(text);
	return [parts[0], parts[1]];
}

function endpoint<T>(text: string, which: "start" | "end", read: () => T): T {
	try {
		return read();
	} catch (cause) {
		throw new InvalidRangeEndpointError(text, which, { cause });
	}
}

export function parseDateRange(text: string): DateRange {
	const [a, b] = splitRangeText(text);
	return dateRange(
		endpoint(text, "start", () => toDate(a)),
		endpoint(text, "end", () => toDate(b)),
	);
}

export function parseDateTimeRange(text: string): DateTimeRange {
	const [a, b] = splitRangeText(text);
	return dateTimeRange(
		endpoint(text, "start", () => toDateTime(a)),
		endpoint(text, "end", () => toDateTime(b)),
	);
}

export function parseTimeRange(text: string): TimeRange {
	const [a, b] = splitRangeText(text);
	return timeRange(
		endpoint(text, "start", () => toTime(a)),
		endpoint(text, "end", () => toTime(b)),
	);
}

/** '2026-W42' | '2026-10' | '2026-Q4' | '2026' | '2026-10-14'. */
export function parsePeriod(key: string): Period {
	let m: RegExpExecArray | null;
	if ((m = /^(\d{4})-W(\d{2})$/.exec(key))) {
		const year = Number(m[1]),
			week = Number(m[2]);
		try {
			return period("week", fromISOWeek(year, week));
		} catch (e) {
			if (e instanceof NoSuchWeekError)
				throw new PeriodKeyWeekError(key, year, week, e.weeksInYear, {
					cause: e,
				});
			throw e;
		}
	}
	if ((m = /^(\d{4})-Q([1-4])$/.exec(key))) {
		const d = safeDate(Number(m[1]), (Number(m[2]) - 1) * 3 + 1, 1);
		if (!d) throw new PeriodKeyDateError(key);
		return period("quarter", d);
	}
	if ((m = /^(\d{4})-(\d{2})$/.exec(key))) {
		const d = safeDate(Number(m[1]), Number(m[2]), 1);
		if (!d) throw new PeriodKeyDateError(key);
		return period("month", d);
	}
	if ((m = /^(\d{4})$/.exec(key))) {
		const d = safeDate(Number(m[1]), 1, 1);
		if (!d) throw new PeriodKeyDateError(key);
		return period("year", d);
	}
	if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
		try {
			return period("day", toDate(key));
		} catch (cause) {
			throw new PeriodKeyDateError(key, { cause });
		}
	}
	throw new PeriodKeySyntaxError(key);
}
