import { mod, pad } from "../../utils.ts";
import {
	PresetNeedsDateError,
	TokenNeedsDateError,
	TokenNeedsTimeError,
} from "../errors.ts";
import { quarter, weekOfYear } from "../arithmetic.ts";
import type {
	AnyPlainValue,
	AnyRange,
	DurationUnit,
	PlainDate,
	PlainTime,
} from "../types.ts";
import {
	DURATION_ORDER,
	MS_PER_HOUR,
	MS_PER_MINUTE,
	MS_PER_SECOND,
} from "../utils.ts";
import {
	DURATIONS,
	MERIDIEM,
	monthName,
	ordinalSuffix,
	weekdayName,
} from "./names.ts";

const DATE_TOKENS: Record<string, (d: PlainDate) => string> = {
	YYYY: d => {
		const y = d.year;
		return y >= 0 && y <= 9999
			? pad(y, 4)
			: (y < 0 ? "-" : "+") + pad(Math.abs(y), 6);
	},
	YY: d => pad(mod(d.year, 100)),
	Q: d => String(quarter(d)),
	MMMM: d => monthName(d.month, "long"),
	MMM: d => monthName(d.month, "short"),
	MM: d => pad(d.month),
	M: d => String(d.month),
	DDDD: d => pad(d.dayOfYear, 3),
	DDD: d => String(d.dayOfYear),
	DD: d => pad(d.day),
	D: d => String(d.day),
	Do: d => `${d.day}${ordinalSuffix(d.day)}`,
	dddd: d => weekdayName(d.dayOfWeek, "long"),
	ddd: d => weekdayName(d.dayOfWeek, "short"),
	dd: d => weekdayName(d.dayOfWeek, "short").slice(0, 2),
	d: d => String(d.dayOfWeek % 7), // Sunday = 0
	E: d => String(d.dayOfWeek),
	W: d => String(weekOfYear(d).week),
	WW: d => pad(weekOfYear(d).week),
	GGGG: d => pad(weekOfYear(d).year, 4),
};

const hour12 = (t: PlainTime): number => (t.hour % 12 === 0 ? 12 : t.hour % 12);

const TIME_TOKENS: Record<string, (t: PlainTime) => string> = {
	HH: t => pad(t.hour),
	H: t => String(t.hour),
	hh: t => pad(hour12(t)),
	h: t => String(hour12(t)),
	mm: t => pad(t.minute),
	m: t => String(t.minute),
	ss: t => pad(t.second),
	s: t => String(t.second),
	SSS: t => pad(t.millisecond, 3),
	SS: t => pad(Math.floor(t.millisecond / 10)),
	S: t => String(Math.floor(t.millisecond / 100)),
	A: t => MERIDIEM[t.hour < 12 ? 0 : 1],
	a: t => MERIDIEM[t.hour < 12 ? 0 : 1].toLowerCase(),
};

const TOKEN_SOURCE =
	"\\[[^\\]]*\\]|" +
	[...Object.keys(DATE_TOKENS), ...Object.keys(TIME_TOKENS)]
		.sort((a, b) => b.length - a.length)
		.join("|");

export const tokenRegExp = (): RegExp => new RegExp(TOKEN_SOURCE, "g");

const DATE_PRESETS = {
	short: "DD/MM/YYYY",
	medium: "D MMM YYYY",
	long: "D MMMM YYYY",
	full: "dddd, D MMMM YYYY",
} as const;
const TIME_PRESETS = {
	short: "HH:mm",
	medium: "HH:mm:ss",
	long: "HH:mm:ss",
	full: "HH:mm:ss",
} as const;
const MONTH_DAY = "D MMM";

type Preset =
	"iso" | "monthDay" | keyof (typeof DATE_PRESETS | typeof TIME_PRESETS);
const PRESETS = new Set<string>([
	"iso",
	"monthDay",
	...Object.keys(DATE_PRESETS),
]);
const isPreset = (fmt: string): fmt is Preset => PRESETS.has(fmt);

function formatPreset(v: AnyPlainValue, preset: Preset): string {
	if (preset === "iso") return v.toString();
	if (v instanceof Temporal.PlainTime) {
		if (preset === "monthDay")
			throw new PresetNeedsDateError(preset, "time");
		return format(v, TIME_PRESETS[preset]);
	}
	if (preset === "monthDay") return format(v, MONTH_DAY);
	const date = DATE_PRESETS[preset];
	return v instanceof Temporal.PlainDate
		? format(v, date)
		: format(v, `${date} ${TIME_PRESETS.short}`);
}

/**
 * Tokens:
 *   YYYY YY Q  MMMM MMM MM M  DD D Do DDD DDDD  dddd ddd dd d E
 *   W WW GGGG (ISO week and ISO week-year)
 *   HH H hh h  mm m  ss s  SSS SS S  A a   [escaped text]
 * Presets: 'iso' 'short' 'medium' 'long' 'full' 'monthDay'
 */
export function format(value: AnyPlainValue, fmt: string): string;
export function format(value: AnyPlainValue, preset: Preset): string;
export function format(value: AnyPlainValue, fmtOrPreset: string): string {
	if (isPreset(fmtOrPreset)) return formatPreset(value, fmtOrPreset);
	const date =
		value instanceof Temporal.PlainTime
			? null
			: value instanceof Temporal.PlainDate
				? value
				: value.toPlainDate();
	const time =
		value instanceof Temporal.PlainDate
			? null
			: value instanceof Temporal.PlainTime
				? value
				: value.toPlainTime();
	return fmtOrPreset.replace(tokenRegExp(), tok => {
		if (tok.startsWith("[")) return tok.slice(1, -1);
		const df = DATE_TOKENS[tok];
		if (df) {
			if (!date) throw new TokenNeedsDateError(tok, fmtOrPreset);
			return df(date);
		}
		const tf = TIME_TOKENS[tok];
		if (tf) {
			if (!time) throw new TokenNeedsTimeError(tok, fmtOrPreset);
			return tf(time);
		}
		return tok;
	});
}

/**
 * "2 hours, 5 minutes" (long) | "2 hr 5 min" (short) | "2h 5m" (narrow)
 *
 * The time-of-day fields are balanced first (90 minutes -> 1 hour, 30 minutes)
 * but never carried into days. Only the `maxUnits` largest non-zero units are
 * shown
 */
export function humanizeDuration(
	d: Temporal.Duration | Temporal.DurationLike,
	opts: { style?: "long" | "short" | "narrow"; maxUnits?: number } = {},
): string {
	const { style = "long", maxUnits = 2 } = opts;
	const duration = Temporal.Duration.from(d);
	const timeMs = Math.abs(
		duration.hours * MS_PER_HOUR +
			duration.minutes * MS_PER_MINUTE +
			duration.seconds * MS_PER_SECOND +
			duration.milliseconds,
	);
	const parts: Record<DurationUnit, number> = {
		years: Math.abs(duration.years),
		months: Math.abs(duration.months),
		weeks: Math.abs(duration.weeks),
		days: Math.abs(duration.days),
		hours: Math.trunc(timeMs / MS_PER_HOUR),
		minutes: Math.trunc((timeMs % MS_PER_HOUR) / MS_PER_MINUTE),
		seconds: Math.trunc((timeMs % MS_PER_MINUTE) / MS_PER_SECOND),
		milliseconds: timeMs % MS_PER_SECOND,
	};
	const units = DURATION_ORDER.filter(u => parts[u] !== 0).slice(
		0,
		Math.max(1, maxUnits),
	);
	if (!units.length)
		return style === "long"
			? "0 seconds"
			: style === "short"
				? "0 sec"
				: "0s";
	const text = units
		.map(u => {
			const v = parts[u];
			const l = DURATIONS[u];
			return style === "long"
				? `${v} ${l.long[v === 1 ? 0 : 1]}`
				: style === "short"
					? `${v} ${l.short}`
					: `${v}${l.narrow}`;
		})
		.join(style === "long" ? ", " : " ");
	return duration.sign < 0 ? `-${text}` : text;
}

export const rangeToString = (r: AnyRange): string => `${r.start}/${r.end}`;
