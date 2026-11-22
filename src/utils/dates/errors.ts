import { pad } from "../utils.ts";
import { ordinalSuffix, WEEKDAYS } from "./format/names.ts";

export class DateUtilError extends Error {
	protected constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = new.target.name;
	}
}

export class InvalidFormatError extends DateUtilError {}

export class PresetNeedsDateError extends InvalidFormatError {
	preset: string;
	valueType: string;

	constructor(preset: string, valueType: string, opts?: ErrorOptions) {
		super(
			`Format preset "${preset}" needs a date, got a ${valueType}`,
			opts,
		);
		this.preset = preset;
		this.valueType = valueType;
	}
}

export class TokenNeedsDateError extends InvalidFormatError {
	token: string;
	format: string;

	constructor(token: string, format: string, opts?: ErrorOptions) {
		super(`Token "${token}" in "${format}" needs a date`, opts);
		this.token = token;
		this.format = format;
	}
}

export class TokenNeedsTimeError extends InvalidFormatError {
	token: string;
	format: string;

	constructor(token: string, format: string, opts?: ErrorOptions) {
		super(`Token "${token}" in "${format}" needs a time`, opts);
		this.token = token;
		this.format = format;
	}
}

export class UnparsableTokenError extends InvalidFormatError {
	token: string;
	format: string;

	constructor(token: string, format: string, opts?: ErrorOptions) {
		super(
			`Token "${token}" in "${format}" cannot be used for parsing`,
			opts,
		);
		this.token = token;
		this.format = format;
	}
}

export class InputFormatMismatchError extends InvalidFormatError {
	input: string;
	format: string;

	constructor(input: string, format: string, opts?: ErrorOptions) {
		super(`"${input}" does not match format "${format}"`, opts);
		this.input = input;
		this.format = format;
	}
}

export class InvalidHour12Error extends InvalidFormatError {
	input: string;
	hour: number;
	constructor(input: string, hour: number, opts?: ErrorOptions) {
		super(`Invalid 12-hour value ${hour} in "${input}"`, opts);
		this.input = input;
		this.hour = hour;
	}
}

export class InvalidDateFieldsError extends InvalidFormatError {
	input: string;
	format: string;
	year: number;
	month: number;
	day: number;

	constructor(
		input: string,
		format: string,
		year: number,
		month: number,
		day: number,
		opts?: ErrorOptions,
	) {
		super(
			`"${input}" is not a real date (${year}-${pad(month, 2)}-${pad(day, 2)})`,
			opts,
		);
		this.input = input;
		this.format = format;
		this.year = year;
		this.month = month;
		this.day = day;
	}
}

export class InvalidTimeFieldsError extends InvalidFormatError {
	input: string;
	format: string;

	constructor(input: string, format: string, opts?: ErrorOptions) {
		super(`"${input}" is not a real time`, opts);
		this.input = input;
		this.format = format;
	}
}

export class MissingDateFieldsError extends InvalidFormatError {
	format: string;

	constructor(format: string, opts?: ErrorOptions) {
		super(
			`Format "${format}" has no date tokens, so no date can be parsed`,
			opts,
		);
		this.format = format;
	}
}

export class MissingTimeFieldsError extends InvalidFormatError {
	format: string;

	constructor(format: string, opts?: ErrorOptions) {
		super(
			`Format "${format}" has no time tokens, so no time can be parsed`,
			opts,
		);
		this.format = format;
	}
}

export class InvalidDurationTextError extends DateUtilError {}

export class EmptyDurationTextError extends InvalidDurationTextError {
	constructor(opts?: ErrorOptions) {
		super("Duration text is empty", opts);
	}
}

export class InvalidIsoDurationError extends InvalidDurationTextError {
	input: string;

	constructor(input: string, opts?: ErrorOptions) {
		super(`"${input}" is not a valid ISO 8601 duration`, opts);
		this.input = input;
	}
}

export class DurationSyntaxError extends InvalidDurationTextError {
	input: string;
	offset: number;

	constructor(input: string, offset: number, opts?: ErrorOptions) {
		super(`Cannot parse duration "${input}" at position ${offset}`, opts);
		this.input = input;
		this.offset = offset;
	}
}

export class FractionalDurationUnitError extends InvalidDurationTextError {
	input: string;
	unit: string;
	value: number;

	constructor(
		input: string,
		unit: string,
		value: number,
		opts?: ErrorOptions,
	) {
		super(
			`"${unit}" cannot be fractional in "${input}" (got ${value})`,
			opts,
		);
		this.input = input;
		this.unit = unit;
		this.value = value;
	}
}

export class InvalidDurationFieldsError extends InvalidDurationTextError {
	input: string;

	constructor(input: string, opts?: ErrorOptions) {
		super(`"${input}" mixes signs or is out of range`, opts);
		this.input = input;
	}
}

export class InvalidRangeError extends DateUtilError {}

export class RangeEndBeforeStartError extends InvalidRangeError {
	start: string;
	end: string;

	constructor(start: string, end: string, opts?: ErrorOptions) {
		super(`Range end ${end} is before start ${start}`, opts);
		this.start = start;
		this.end = end;
	}
}

export class MalformedRangeTextError extends InvalidRangeError {
	text: string;

	constructor(text: string, opts?: ErrorOptions) {
		super(`Expected "start/end", got "${text}"`, opts);
		this.text = text;
	}
}

export class InvalidRangeEndpointError extends InvalidRangeError {
	text: string;
	endpoint: "start" | "end";

	constructor(text: string, endpoint: "start" | "end", opts?: ErrorOptions) {
		super(`Range "${text}" has an invalid ${endpoint}`, opts);
		this.text = text;
		this.endpoint = endpoint;
	}
}

export class InvalidDayCountError extends InvalidRangeError {
	n: number;

	constructor(n: number, opts?: ErrorOptions) {
		super(`Day count must be a positive integer, got ${n}`, opts);
		this.n = n;
	}
}

export class NonPositiveStepError extends InvalidRangeError {
	step: string;

	constructor(step: string, opts?: ErrorOptions) {
		super(
			`Step must be positive and span at least one day, got ${step}`,
			opts,
		);
		this.step = step;
	}
}

export class UnsupportedRangeKindError extends InvalidRangeError {
	operation: string;
	kind: string;

	constructor(operation: string, kind: string, opts?: ErrorOptions) {
		super(`${operation} is not supported for ${kind} ranges`, opts);
		this.operation = operation;
		this.kind = kind;
	}
}

export class InvalidPeriodKeyError extends DateUtilError {}

export class PeriodKeySyntaxError extends InvalidPeriodKeyError {
	key: string;

	constructor(key: string, opts?: ErrorOptions) {
		super(
			`"${key}" is not a period key (YYYY, YYYY-MM, YYYY-Qn, YYYY-Wnn, YYYY-MM-DD)`,
			opts,
		);
		this.key = key;
	}
}

export class PeriodKeyDateError extends InvalidPeriodKeyError {
	key: string;

	constructor(key: string, opts?: ErrorOptions) {
		super(`"${key}" refers to a date that does not exist`, opts);
		this.key = key;
	}
}

export class PeriodKeyWeekError extends InvalidPeriodKeyError {
	key: string;
	year: number;
	week: number;
	weeksInYear: number;

	constructor(
		key: string,
		year: number,
		week: number,
		weeksInYear: number,
		opts?: ErrorOptions,
	) {
		super(
			`Week ${week} does not exist in ${year} (it has ${weeksInYear})`,
			opts,
		);
		this.key = key;
		this.year = year;
		this.week = week;
		this.weeksInYear = weeksInYear;
	}
}

export class NoSuchWeekError extends DateUtilError {
	year: number;
	week: number;
	weeksInYear: number;

	constructor(
		year: number,
		week: number,
		weeksInYear: number,
		opts?: ErrorOptions,
	) {
		super(`ISO year ${year} has ${weeksInYear} weeks, got ${week}`, opts);
		this.year = year;
		this.week = week;
		this.weeksInYear = weeksInYear;
	}
}

const ordinalLabel = (n: number): string =>
	n === -1
		? "last"
		: n < 0
			? `${-n}${ordinalSuffix(-n)}-to-last`
			: `${n}${ordinalSuffix(n)}`;

export class NoSuchWeekdayError extends DateUtilError {
	date: string;
	weekday: number;
	n: number;
	unit: string;

	constructor(
		date: string,
		weekday: number,
		n: number,
		unit: string,
		opts?: ErrorOptions,
	) {
		super(
			`No ${ordinalLabel(n)} ${WEEKDAYS.long[weekday - 1] ?? weekday} in the ${unit} containing ${date}`,
			opts,
		);

		this.date = date;
		this.weekday = weekday;
		this.n = n;
		this.unit = unit;
	}
}

export class InvalidWeekdayError extends DateUtilError {
	weekday: number;

	constructor(weekday: number, opts?: ErrorOptions) {
		super(
			`Weekday must be an integer 1 (Mon) to 7 (Sun), got ${weekday}`,
			opts,
		);
		this.weekday = weekday;
	}
}

export class InvalidMonthError extends DateUtilError {
	month: number;

	constructor(month: number, opts?: ErrorOptions) {
		super(
			`Month must be an integer 1 (January) to 12 (December), got ${month}`,
			opts,
		);
		this.month = month;
	}
}

export class InvalidOrdinalError extends DateUtilError {
	n: number;
	constructor(n: number, opts?: ErrorOptions) {
		super(`n must be a non-zero integer, got ${n}`, opts);
		this.n = n;
	}
}

export class InvalidDateInputError extends DateUtilError {
	input: string;

	constructor(input: string, opts?: ErrorOptions) {
		super(`Cannot read "${input}" as a date`, opts);
		this.input = input;
	}
}

export class InvalidDateTimeInputError extends DateUtilError {
	input: string;

	constructor(input: string, opts?: ErrorOptions) {
		super(`Cannot read "${input}" as a date and time`, opts);
		this.input = input;
	}
}

export class InvalidTimeInputError extends DateUtilError {
	input: string;

	constructor(input: string, opts?: ErrorOptions) {
		super(`Cannot read "${input}" as a time`, opts);
		this.input = input;
	}
}
