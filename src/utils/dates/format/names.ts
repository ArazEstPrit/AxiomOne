import { InvalidMonthError, InvalidWeekdayError } from "../errors.ts";
import type { NameStyle } from "../types.ts";

export const MONTHS = {
	long: [
		"January",
		"February",
		"March",
		"April",
		"May",
		"June",
		"July",
		"August",
		"September",
		"October",
		"November",
		"December",
	],
	short: [
		"Jan",
		"Feb",
		"Mar",
		"Apr",
		"May",
		"Jun",
		"Jul",
		"Aug",
		"Sep",
		"Oct",
		"Nov",
		"Dec",
	],
	narrow: ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"],
} as const;

export function monthName(month: number, style: NameStyle = "long"): string {
	const name = Number.isInteger(month) ? MONTHS[style][month - 1] : undefined;
	if (name === undefined) throw new InvalidMonthError(month);
	return name;
}

export function names(
	kind: "month" | "weekday",
	style: NameStyle = "long",
): string[] {
	return [...(kind === "month" ? MONTHS[style] : WEEKDAYS[style])];
}

export const WEEKDAYS = {
	long: [
		"Monday",
		"Tuesday",
		"Wednesday",
		"Thursday",
		"Friday",
		"Saturday",
		"Sunday",
	],
	short: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
	narrow: ["M", "T", "W", "T", "F", "S", "S"],
} as const;

export function weekdayName(
	weekday: number,
	style: NameStyle = "long",
): string {
	const name = Number.isInteger(weekday)
		? WEEKDAYS[style][weekday - 1]
		: undefined;
	if (name === undefined) throw new InvalidWeekdayError(weekday);
	return name;
}

export function weekdayNames(style: NameStyle = "long"): string[] {
	return names("weekday", style);
}

export const MERIDIEM = ["AM", "PM"] as const;

const SUFFIXES: Record<number, string> = { 1: "st", 2: "nd", 3: "rd" };

export const ordinalSuffix = (n: number): string => {
	const x = Math.abs(n) % 100;
	return x >= 11 && x <= 13 ? "th" : (SUFFIXES[x % 10] ?? "th");
};

export const DURATIONS = {
	years: { long: ["year", "years"], short: "yr", narrow: "y" },
	months: { long: ["month", "months"], short: "mo", narrow: "mo" },
	weeks: { long: ["week", "weeks"], short: "wk", narrow: "w" },
	days: { long: ["day", "days"], short: "d", narrow: "d" },
	hours: { long: ["hour", "hours"], short: "hr", narrow: "h" },
	minutes: { long: ["minute", "minutes"], short: "min", narrow: "m" },
	seconds: { long: ["second", "seconds"], short: "sec", narrow: "s" },
	milliseconds: {
		long: ["millisecond", "milliseconds"],
		short: "ms",
		narrow: "ms",
	},
} as const;
