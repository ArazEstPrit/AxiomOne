import type {
	DateRange,
	DateTimeRange,
	Duration,
	PlainDate,
	PlainDateTime,
	PlainTime,
} from "../types.ts";

export interface ParseFields {
	year?: number;
	quarter?: number;
	month?: number;
	day?: number;
	dayOfYear?: number;
	hour?: number;
	minute?: number;
	second?: number;
	millisecond?: number;
	pm?: boolean;
}

export interface TokenParser {
	pattern: string;
	apply?: (f: ParseFields, raw: string) => void;
}

export interface CompiledFormat {
	regex: RegExp;
	captured: string[];
}

export type NaturalResultKind =
	"date" | "time" | "datetime" | "range" | "duration";

export interface NaturalValueMap {
	date: PlainDate;
	time: PlainTime;
	datetime: PlainDateTime;
	range: DateRange | DateTimeRange;
	duration: Duration;
}

export type NaturalResult<K extends NaturalResultKind = NaturalResultKind> = {
	[P in K]: { kind: P; value: NaturalValueMap[P] };
}[K];

export interface NaturalMatch {
	result: NaturalResult;
	start: number;
	end: number;
	text: string;
}

export interface ParseContext {
	ref: PlainDateTime;
	prefer: "future" | "past" | "nearest";
}
export type NaturalOptions = Partial<ParseContext>;

export interface NaturalRule {
	id: string;
	scan: boolean;
	pattern: RegExp;
	resolve(
		match: RegExpExecArray,
		context: ParseContext,
	): NaturalResult | null;
}

export interface CompiledRule extends NaturalRule {
	anchored: RegExp;
	global: RegExp;
}
