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
	| "void"
	| "undefined"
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

export type Infer<S extends Schema> = S extends Schema
	? ReturnType<S["parse"]>
	: never;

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

type KeptModifiers<S> = (S extends IsOptional ? IsOptional : unknown) &
	(S extends IsNullable ? IsNullable : unknown);

interface ObjectSchemaMetadata<S extends Shape> extends SchemaMetadata<
	ObjectOutput<S>
> {
	readonly kind: "object";
	readonly shape: S;
	readonly unknownKeys: UnknownKeys;
}
export interface ObjectSchema<S extends Shape = Shape> extends Schema<
	ObjectOutput<S>,
	ObjectSchemaMetadata<S>
> {
	extend<E extends Shape>(
		shape: E,
	): ObjectSchema<Omit<S, keyof E> & E> & KeptModifiers<this>;

	pick<K extends keyof S>(
		keys: readonly K[],
	): ObjectSchema<Pick<S, K>> & KeptModifiers<this>;

	omit<K extends keyof S>(
		keys: readonly K[],
	): ObjectSchema<Omit<S, K>> & KeptModifiers<this>;

	partial(): ObjectSchema<{ [K in keyof S]: S[K] & IsOptional }> &
		KeptModifiers<this>;

	strict(): this;
	strip(): this;
	passthrough(): this;
}

interface ArraySchemaMetadata<
	T,
	S extends Schema = Schema<T>,
> extends SchemaMetadata<T[]> {
	readonly kind: "array";
	readonly item: S;
	readonly minLength?: number;
	readonly maxLength?: number;
}

export interface ArraySchema<T, S extends Schema = Schema<T>> extends Schema<
	T[],
	ArraySchemaMetadata<T, S>
> {
	min(length: number): this;
	max(length: number): this;
	length(length: number): this;
}

interface RecordSchemaMetadata<
	T,
	S extends Schema = Schema<T>,
> extends SchemaMetadata<Record<string, T>> {
	readonly kind: "record";
	readonly valueSchema: S;
}

export interface RecordSchema<T, S extends Schema = Schema<T>> extends Schema<
	Record<string, T>,
	RecordSchemaMetadata<T, S>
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

export interface UnknownSchema extends Schema<
	unknown,
	SchemaMetadata<unknown> & { readonly kind: "unknown" }
> {}

export interface NullSchema extends Schema<
	null,
	SchemaMetadata<null> & { readonly kind: "null" }
> {}

export interface UndefinedSchema extends Schema<
	undefined,
	SchemaMetadata<undefined> & { readonly kind: "undefined" }
> {}

export interface VoidSchema extends Schema<
	void,
	SchemaMetadata<void> & { readonly kind: "void" }
> {
	default: never;
}

// Magic type fuckery

type IsAny<T> = 0 extends 1 & T ? true : false;
type Equals<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type IsUnion<T, U = T> = T extends unknown
	? [U] extends [T]
		? false
		: true
	: never;
type Constrain<T, C> = T extends C ? T : never;
type KindSchema<T, K extends string> = Schema<
	T,
	SchemaMetadata<T> & { kind: K }
>;

export type SchemaOf<T> =
	Resolve<T> extends infer R ? Constrain<R, Schema<any, any>> : never;

type Resolve<T> =
	IsAny<T> extends true
		? Schema<T>
		: unknown extends T
			? KindSchema<unknown, "unknown">
			: [T] extends [never]
				? never
				: [T] extends [null]
					? KindSchema<null, "null">
					: [T] extends [undefined]
						? KindSchema<undefined, "undefined">
						: [T] extends [void]
							? VoidSchema
							: BaseSchema<Exclude<T, null | undefined>> &
									(undefined extends T
										? IsOptional
										: unknown) &
									(null extends T ? IsNullable : unknown);

type BaseSchema<T> =
	Equals<T, boolean> extends true
		? BooleanSchema
		: Equals<T, PlainDateTime> extends true
			? DateTimeSchema
			: Equals<T, PlainDate> extends true
				? DateSchema
				: Equals<T, PlainTime> extends true
					? TimeSchema
					: IsUnion<T> extends true
						? UnionOrEnum<T>
						: SingleSchema<T>;

type UnionOrEnum<T> = [T] extends [EnumValue]
	? string extends T
		? UnionOf<T>
		: number extends T
			? UnionOf<T>
			: EnumSchema<Constrain<T, EnumValue>>
	: UnionOf<T>;

type UnionOf<T> = UnionSchema<readonly Member<T>[]>;
type Member<T> =
	| (Extract<T, boolean> extends never
			? never
			: Equals<Extract<T, boolean>, boolean> extends true
				? BooleanSchema
				: LiteralSchema<Constrain<Extract<T, boolean>, boolean>>)
	| (Exclude<T, boolean> extends infer R
			? R extends unknown
				? SingleSchema<R>
				: never
			: never);

type SingleSchema<T> = [T] extends [boolean]
	? LiteralSchema<Constrain<T, boolean>>
	: [T] extends [string]
		? {} extends Record<Constrain<T, string>, 1>
			? StringSchema
			: LiteralSchema<Constrain<T, string>>
		: [T] extends [number]
			? number extends T
				? NumberSchema
				: LiteralSchema<Constrain<T, number>>
			: Equals<T, PlainDateTime> extends true
				? DateTimeSchema
				: Equals<T, PlainDate> extends true
					? DateSchema
					: Equals<T, PlainTime> extends true
						? TimeSchema
						: [T] extends [readonly unknown[]]
							? ListSchema<Constrain<T, readonly unknown[]>>
							: [T] extends [object]
								? string extends keyof T
									? RecordSchema<T[keyof T]>
									: ObjectSchema<ShapeOf<T>>
								: never;

type ListSchema<T extends readonly unknown[]> = number extends T["length"]
	? ArraySchema<T[number]>
	: TupleSchema<
			Constrain<
				{ -readonly [K in keyof T]: SchemaOf<T[K]> },
				readonly Schema[]
			>
		>;

export type ShapeOf<T> = Constrain<
	{
		[K in keyof T]-?: SchemaOf<
			T[K] | ({} extends Pick<T, K> ? undefined : never)
		>;
	},
	Shape
>;
