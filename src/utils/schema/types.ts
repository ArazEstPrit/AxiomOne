import type { PlainDate, PlainDateTime, PlainTime } from "#utils/dates";
import { SchemaValidationError } from "./errors.ts";

export type ValidationPathSegment = string | number;

export type Validator<T> = (value: T) => boolean | void;
export type Default<T> = T | (() => T);

export type SafeParseResult<T> =
	| {
			success: true;
			result: T;
	  }
	| {
			success: false;
			error: SchemaValidationError;
	  };

export type SchemaKind =
	| "string"
	| "number"
	| "boolean"
	| "date"
	| "datetime"
	| "time"
	| "literal"
	| "enum"
	| "object"
	| "array"
	| "record"
	| "union"
	| "unknown"
	| "null"
	| "lazy"
	| "tuple"
	| "intersection";

export interface SchemaAnnotations {
	title?: string;
	description?: string;
}

export interface SchemaMetadata<T> extends SchemaAnnotations {
	kind: SchemaKind;
	optional?: boolean;
	nullable?: boolean;
	default?: Default<T>;
}

declare const OPTIONAL: unique symbol;
declare const NULLABLE: unique symbol;
declare const DEFAULT: unique symbol;

export type IsOptional = { readonly [OPTIONAL]: true };
export type IsNullable = { readonly [NULLABLE]: true };
export type HasDefault = { readonly [DEFAULT]: true };

export type Output<T, S> =
	| (S extends HasDefault
			? Exclude<T, undefined>
			: S extends IsOptional
				? T | undefined
				: T)
	| (S extends IsNullable ? null : never);

export type Infer<S extends Schema> = ReturnType<S["parse"]>;

export interface Schema<
	T = unknown,
	M extends SchemaMetadata<T> = SchemaMetadata<T>,
> {
	readonly metadata: Readonly<M>;

	parse(input: unknown): Output<T, this>;
	safeParse(input: unknown): SafeParseResult<Output<T, this>>;

	optional(): this & IsOptional;
	nullable(): this & IsNullable;
	default(value: Default<T>): this & HasDefault;
	validate(validator: Validator<Output<T, this>>, message?: string): this;
	meta(metadata: SchemaAnnotations): this;
}

interface StringSchemaMetadata extends SchemaMetadata<string> {
	readonly kind: "string";
	readonly minLength?: number;
	readonly maxLength?: number;
	readonly pattern?: RegExp;
}
export interface StringSchema extends Schema<string, StringSchemaMetadata> {
	min(length: number): this;
	max(length: number): this;
	length(length: number): this;
	nonempty(): this;
	regex(pattern: RegExp, message?: string): this;
	trim(): this;
}

interface NumberSchemaMetadata extends SchemaMetadata<number> {
	readonly kind: "number";
	readonly minValue?: number;
	readonly minExclusive?: boolean;
	readonly maxValue?: number;
	readonly maxExclusive?: boolean;
	readonly integer?: boolean;
}

export interface NumberSchema extends Schema<number, NumberSchemaMetadata> {
	min(value: number, exclusive?: boolean): this;
	max(value: number, exclusive?: boolean): this;
	int(): this;
	positive(): this;
	nonnegative(): this;
}

interface BooleanSchemaMetadata extends SchemaMetadata<boolean> {
	readonly kind: "boolean";
}
export interface BooleanSchema extends Schema<boolean, BooleanSchemaMetadata> {}

export interface DateSchemaMetadata extends SchemaMetadata<PlainDate> {
	readonly kind: "date";
}
export interface DateSchema extends Schema<PlainDate, DateSchemaMetadata> {}

export interface DateTimeSchemaMetadata extends SchemaMetadata<PlainDateTime> {
	readonly kind: "datetime";
}
export interface DateTimeSchema extends Schema<
	PlainDateTime,
	DateTimeSchemaMetadata
> {}

export interface TimeSchemaMetadata extends SchemaMetadata<PlainTime> {
	readonly kind: "time";
}
export interface TimeSchema extends Schema<PlainTime, TimeSchemaMetadata> {}

export type EnumValue = string | number;

export interface EnumSchemaMetadata<T> extends SchemaMetadata<T> {
	readonly kind: "enum";
	readonly values: T[];
}
export interface EnumSchema<T extends EnumValue> extends Schema<
	T,
	EnumSchemaMetadata<T>
> {}

export type LiteralValue = string | number | boolean | null;

export interface LiteralSchemaMetadata<T> extends SchemaMetadata<T> {
	readonly kind: "literal";
	readonly value: T;
}
export interface LiteralSchema<T extends LiteralValue> extends Schema<
	T,
	LiteralSchemaMetadata<T>
> {}

export type Shape = Readonly<Record<string, Schema>>;

type OptionalKeys<S extends Shape> = {
	[K in keyof S]-?: undefined extends Infer<S[K]> ? K : never;
}[keyof S];

type RequiredKeys<S extends Shape> = Exclude<keyof S, OptionalKeys<S>>;

type Simplify<T> = {
	[K in keyof T]: T[K];
} & {};

export type ObjectOutput<S extends Shape> = Simplify<
	{
		[K in RequiredKeys<S>]: Infer<S[K]>;
	} & {
		[K in OptionalKeys<S>]?: Exclude<Infer<S[K]>, undefined>;
	}
>;

export type UnknownKeys = "reject" | "strip" | "passthrough";

interface ObjectSchemaMetadata<S extends Shape> extends SchemaMetadata<
	ObjectOutput<S>
> {
	readonly kind: "object";
	readonly shape: S;
	readonly unknownKeys: UnknownKeys;
}
export interface ObjectSchema<S extends Shape> extends Schema<
	ObjectOutput<S>,
	ObjectSchemaMetadata<S>
> {
	extend<E extends Shape>(shape: E): ObjectSchema<Omit<S, keyof E> & E>;

	pick<K extends keyof S>(keys: readonly K[]): ObjectSchema<Pick<S, K>>;

	omit<K extends keyof S>(keys: readonly K[]): ObjectSchema<Omit<S, K>>;

	partial(): ObjectSchema<{ [K in keyof S]: S[K] & IsOptional }>;

	strict(): this;
	strip(): this;
	passthrough(): this;
}

interface ArraySchemaMetadata<T> extends SchemaMetadata<T[]> {
	readonly kind: "array";
	readonly item: Schema<T>;
	readonly minLength?: number;
	readonly maxLength?: number;
}
export interface ArraySchema<T> extends Schema<T[], ArraySchemaMetadata<T>> {
	min(length: number): this;
	max(length: number): this;
	length(length: number): this;
}

interface RecordSchemaMetadata<T> extends SchemaMetadata<Record<string, T>> {
	readonly kind: "record";
	readonly valueSchema: Schema<T>;
}
export interface RecordSchema<T> extends Schema<
	Record<string, T>,
	RecordSchemaMetadata<T>
> {}

// Looks like an object but is really an array
export type TupleOutput<S extends readonly Schema[]> = {
	[K in keyof S]: Infer<S[K]>;
};

interface TupleSchemaMetadata<
	S extends readonly Schema[],
> extends SchemaMetadata<TupleOutput<S>> {
	readonly kind: "tuple";
	readonly items: S;
}
export interface TupleSchema<S extends readonly Schema[]> extends Schema<
	TupleOutput<S>,
	TupleSchemaMetadata<S>
> {}

interface UnionSchemaMetadata<
	S extends readonly Schema[],
> extends SchemaMetadata<Infer<S[number]>> {
	readonly kind: "union";
	readonly schemas: S;
}
export interface UnionSchema<S extends readonly Schema[]> extends Schema<
	Infer<S[number]>,
	UnionSchemaMetadata<S>
> {}

interface LazySchemaMetadata<T> extends SchemaMetadata<T> {
	readonly kind: "lazy";
	readonly getter: () => Schema<T>;
}
export interface LazySchema<T> extends Schema<T, LazySchemaMetadata<T>> {}

type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
	JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
