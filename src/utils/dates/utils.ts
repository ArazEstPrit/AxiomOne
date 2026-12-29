import {
	InvalidDateInputError,
	InvalidDateTimeInputError,
	InvalidTimeInputError,
	InvalidWeekdayError,
} from "./errors.ts";
import type {
	DateInput,
	DateUnit,
	DurationUnit,
	PlainDate,
	PlainDateTime,
	PlainTime,
	TimeUnit,
	Weekday,
} from "./types.ts";

export const cmpDate = Temporal.PlainDate.compare;
export const cmpDateTime = Temporal.PlainDateTime.compare;
export const cmpTime = Temporal.PlainTime.compare;

const describe = (x: unknown): string =>
	typeof x === "string"
		? x
		: typeof x === "object" &&
			  x !== null &&
			  Object.getPrototypeOf(x) === Object.prototype
			? JSON.stringify(x)
			: String(x);

export function toDate(value: DateInput): PlainDate {
	if (value instanceof Temporal.PlainDate) return value;
	try {
		return Temporal.PlainDate.from(value, { overflow: "reject" });
	} catch (cause) {
		throw new InvalidDateInputError(describe(value), { cause });
	}
}

export function toDateTime(value: PlainDateTime | string): PlainDateTime {
	if (value instanceof Temporal.PlainDateTime) return value;
	try {
		return Temporal.PlainDateTime.from(value, { overflow: "reject" });
	} catch (cause) {
		throw new InvalidDateTimeInputError(describe(value), { cause });
	}
}

export function toTime(value: PlainTime | string): PlainTime {
	if (value instanceof Temporal.PlainTime) return value;
	try {
		return Temporal.PlainTime.from(value, { overflow: "reject" });
	} catch (cause) {
		throw new InvalidTimeInputError(describe(value), { cause });
	}
}

export function assertWeekday(weekday: number): asserts weekday is Weekday {
	if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7)
		throw new InvalidWeekdayError(weekday);
}

export const MS_PER_SECOND = 1_000;
export const MS_PER_MINUTE = 60 * MS_PER_SECOND;
export const MS_PER_HOUR = 60 * MS_PER_MINUTE;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

export const END_OF_DAY = Temporal.PlainTime.from("23:59:59.999999999");
export const MIDNIGHT = Temporal.PlainTime.from("00:00");

export const WEEKEND_FIRST: Weekday = 6;
export const WEEKEND_LAST: Weekday = 7;

export const UNIT_RANK: Record<DateUnit, number> = {
	day: 0,
	week: 1,
	month: 2,
	quarter: 3,
	year: 4,
};

export const DURATION_ORDER: readonly DurationUnit[] = [
	"years",
	"months",
	"weeks",
	"days",
	"hours",
	"minutes",
	"seconds",
	"milliseconds",
];

export const msOfDay = (t: PlainTime): number =>
	((t.hour * 60 + t.minute) * 60 + t.second) * 1000 + t.millisecond;

// Both of these convert to and from epoch time
export const toMs = (dt: PlainDateTime): number =>
	dt.toZonedDateTime(Temporal.Now.timeZoneId()).epochMilliseconds;

export const fromMs = (ms: number): PlainDateTime =>
	Temporal.Instant.fromEpochMilliseconds(Math.round(ms))
		.toZonedDateTimeISO(Temporal.Now.timeZoneId())
		.toPlainDateTime();

// not a real timestamp
export const wallMs = (dt: PlainDateTime): number =>
	dt.toZonedDateTime("UTC").epochMilliseconds;

export const scaleDuration = (
	d: Temporal.Duration,
	n: number,
): Temporal.Duration =>
	Temporal.Duration.from({
		years: d.years * n,
		months: d.months * n,
		weeks: d.weeks * n,
		days: d.days * n,
		hours: d.hours * n,
		minutes: d.minutes * n,
		seconds: d.seconds * n,
		milliseconds: d.milliseconds * n,
		microseconds: d.microseconds * n,
		nanoseconds: d.nanoseconds * n,
	});

export const isTimeUnit = (unit: string): unit is TimeUnit =>
	unit === "hour" ||
	unit === "minute" ||
	unit === "second" ||
	unit === "millisecond";

export const safeDate = (
	year: number,
	month: number,
	day: number,
): PlainDate | null => {
	try {
		return Temporal.PlainDate.from(
			{ year, month, day },
			{ overflow: "reject" },
		);
	} catch {
		return null;
	}
};
