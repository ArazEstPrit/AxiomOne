export type PlainDate = Temporal.PlainDate;
export type PlainTime = Temporal.PlainTime;
export type PlainDateTime = Temporal.PlainDateTime;
export type Duration = Temporal.Duration;

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type DateUnit = "year" | "quarter" | "month" | "week" | "day";
export type TimeUnit = "hour" | "minute" | "second" | "millisecond";

export type RelativeUnit =
	"second" | "minute" | "hour" | "day" | "week" | "month" | "year";

export type DateInput =
	PlainDate | PlainDateTime | Temporal.PlainDateLike | string;

export type DurationInput = Duration | Temporal.DurationLike | string;

export type DurationUnit =
	| "years"
	| "months"
	| "weeks"
	| "days"
	| "hours"
	| "minutes"
	| "seconds"
	| "milliseconds";

export type AnyPlainValue =
	Temporal.PlainDate | Temporal.PlainTime | Temporal.PlainDateTime;
export type NameStyle = "long" | "short" | "narrow";

export interface DateRange {
	readonly start: PlainDate;
	readonly end: PlainDate;
}

export interface DateTimeRange {
	readonly start: PlainDateTime;
	readonly end: PlainDateTime;
}

export interface TimeRange {
	readonly start: PlainTime;
	readonly end: PlainTime;
}

export type AnyRange = DateRange | DateTimeRange | TimeRange;

export interface Period extends DateRange {
	readonly unit: DateUnit;
	/** '2026-10-14' | '2026-W42' | '2026-10' | '2026-Q4' | '2026' */
	readonly key: string;
}

export interface CalendarGridCell {
	date: Temporal.PlainDate;
	inMonth: boolean;
	isToday: boolean;
	isWeekend: boolean;
}
