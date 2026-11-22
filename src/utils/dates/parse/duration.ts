import {
	DurationSyntaxError,
	EmptyDurationTextError,
	FractionalDurationUnitError,
	InvalidDurationFieldsError,
	InvalidIsoDurationError,
} from "../errors.ts";
import type { Duration, DurationInput, DurationUnit } from "../types.ts";
import {
	DURATION_ORDER,
	MS_PER_DAY,
	MS_PER_HOUR,
	MS_PER_MINUTE,
	MS_PER_SECOND,
} from "../utils.ts";

export const DURATION_UNIT_ALIASES: Record<DurationUnit, readonly string[]> = {
	years: ["years", "year", "yrs", "yr", "y"],
	months: ["months", "month", "mos", "mo"],
	weeks: ["weeks", "week", "wks", "wk", "w"],
	days: ["days", "day", "d"],
	hours: ["hours", "hour", "hrs", "hr", "h"],
	minutes: ["minutes", "minute", "mins", "min", "m"],
	seconds: ["seconds", "second", "secs", "sec", "s"],
	milliseconds: [
		"milliseconds",
		"millisecond",
		"millis",
		"msecs",
		"msec",
		"ms",
	],
};

const ALIAS_TO_UNIT = new Map<string, DurationUnit>(
	DURATION_ORDER.flatMap(u =>
		DURATION_UNIT_ALIASES[u].map(a => [a, u] as const),
	),
);

export function durationUnitSource(
	units: readonly DurationUnit[] = DURATION_ORDER,
	opts: { allowSingleLetter?: boolean } = {},
): string {
	const { allowSingleLetter = true } = opts;
	const all = units
		.flatMap(u => DURATION_UNIT_ALIASES[u])
		.filter(a => allowSingleLetter || a.length > 1)
		.sort((a, b) => b.length - a.length);
	return `(?:${all.join("|")})`;
}

export const durationUnitOf = (word: string): DurationUnit | undefined =>
	ALIAS_TO_UNIT.get(word.toLowerCase());

const TOKEN = new RegExp(
	`\\s*([+-]?\\d+(?:\\.\\d+)?|an?)\\s*(${durationUnitSource()})(?![a-z])\\s*(?:,|and)?`,
	"iy",
);

/**
 * Parses "1h 30m", "2 days, 3 hours", "an hour", "1.5 days", or ISO "PT1H30M"
 * Fractions are allowed for weeks and smaller (1.5 days = 1 day 12 h)
 */
export function parseDuration(input: string): Duration {
	const str = input.trim();
	if (!str) throw new EmptyDurationTextError();

	if (/^[-+]?P/i.test(str)) {
		try {
			return Temporal.Duration.from(str.toUpperCase());
		} catch (cause) {
			throw new InvalidIsoDurationError(input, { cause });
		}
	}

	const lead = input.length - input.trimStart().length;
	const parts: Record<DurationUnit, number> = {
		years: 0,
		months: 0,
		weeks: 0,
		days: 0,
		hours: 0,
		minutes: 0,
		seconds: 0,
		milliseconds: 0,
	};
	let fracMs = 0;

	for (let pos = 0; pos < str.length;) {
		TOKEN.lastIndex = pos;
		const m = TOKEN.exec(str);
		if (!m) throw new DurationSyntaxError(input, pos + lead);
		pos = TOKEN.lastIndex;

		const raw = m[1]!.toLowerCase();
		const unit = durationUnitOf(m[2]!)!;
		let whole = 1;
		let frac = 0;
		if (raw !== "a" && raw !== "an") {
			const sign = raw.startsWith("-") ? -1 : 1;
			const [ip = "0", fp = ""] = raw.replace(/^[+-]/, "").split(".");
			whole = Number(ip) * sign;
			frac = fp ? Number(`0.${fp}`) * sign : 0;
		}

		switch (unit) {
			case "years":
			case "months":
				if (frac !== 0)
					throw new FractionalDurationUnitError(
						input,
						unit,
						Number(raw),
					);
				parts[unit] += whole;
				break;
			case "weeks":
				parts.weeks += whole;
				fracMs += frac * 7 * MS_PER_DAY;
				break;
			case "days":
				parts.days += whole;
				fracMs += frac * MS_PER_DAY;
				break;
			case "hours":
				parts.hours += whole;
				fracMs += frac * MS_PER_HOUR;
				break;
			case "minutes":
				parts.minutes += whole;
				fracMs += frac * MS_PER_MINUTE;
				break;
			case "seconds":
				parts.seconds += whole;
				fracMs += frac * MS_PER_SECOND;
				break;
			case "milliseconds":
				parts.milliseconds += whole;
				fracMs += frac;
				break;
		}
	}

	const extra = Math.round(fracMs);
	parts.days += Math.trunc(extra / MS_PER_DAY);
	let rem = extra % MS_PER_DAY;
	parts.hours += Math.trunc(rem / MS_PER_HOUR);
	rem %= MS_PER_HOUR;
	parts.minutes += Math.trunc(rem / MS_PER_MINUTE);
	rem %= MS_PER_MINUTE;
	parts.seconds += Math.trunc(rem / MS_PER_SECOND);
	parts.milliseconds += rem % MS_PER_SECOND;

	try {
		return Temporal.Duration.from(parts);
	} catch (cause) {
		throw new InvalidDurationFieldsError(input, { cause });
	}
}

export function tryParseDuration(input: string): Duration | null {
	try {
		return parseDuration(input);
	} catch {
		return null;
	}
}

export function toDuration(d: DurationInput): Duration {
	if (typeof d === "string") return parseDuration(d);
	try {
		return Temporal.Duration.from(d);
	} catch (cause) {
		throw new InvalidDurationFieldsError(JSON.stringify(d), { cause });
	}
}
