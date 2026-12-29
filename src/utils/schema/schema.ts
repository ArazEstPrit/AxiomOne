// shameless temu copy of zod

import type {
	Schema,
	StringSchema,
	NumberSchema,
	BooleanSchema,
	DateSchema,
	DateTimeSchema,
	TimeSchema,
	Shape,
	ObjectSchema,
	UnknownKeys,
	ObjectOutput,
	Infer,
	ArraySchema,
	TupleOutput,
	JsonValue,
	RecordSchema,
	TupleSchema,
	UnionSchema,
	LazySchema,
	LiteralSchema,
	LiteralValue,
	EnumSchema,
	EnumValue,
	VoidSchema,
	SchemaAnnotations,
} from "./types.ts";
import {
	SchemaValidationError,
	CustomValidationError,
	DefaultValueError,
	StringMinLengthError,
	StringMaxLengthError,
	InvalidFormatError,
	InvalidTypeError,
	NumberMinError,
	NumberMaxError,
	NotIntegerError,
	InvalidNumberError,
	InvalidLiteralError,
	InvalidEnumValueError,
	UnknownKeyError,
	ArrayMinLengthError,
	ArrayMaxLengthError,
	TupleLengthError,
	UnionError,
} from "./errors.ts";
import { isPlainObject, trycatch } from "../utils.ts";
import {
	parseNatural,
	type PlainDate,
	type PlainDateTime,
	type PlainTime,
} from "#utils/dates";

function receivedType(value: unknown): string {
	if (value === null) return "null";
	if (Array.isArray(value)) return "array";

	if (value instanceof Temporal.PlainDate) return "PlainDate";
	if (value instanceof Temporal.PlainDateTime) return "PlainDateTime";
	if (value instanceof Temporal.PlainTime) return "PlainTime";

	return typeof value;
}

function withPath<T>(segment: string | number, callback: () => T): T {
	try {
		return callback();
	} catch (error) {
		if (error instanceof SchemaValidationError) {
			if (typeof segment === "number") error.setIndex(segment);
			else error.setParent(segment);
		}

		throw error;
	}
}

function defineOwn(
	target: Record<string, unknown>,
	key: string,
	value: unknown,
): void {
	Object.defineProperty(target, key, {
		value,
		enumerable: true,
		configurable: true,
		writable: true,
	});
}

function schema<S extends Schema>(
	parse: S["parse"],
	metadata: S["metadata"],
	schemaFactory = schema,
): S {
	const s = {
		metadata: { ...metadata },
		parse,

		safeParse: input =>
			trycatch(
				() => ({ success: true, result: s.parse(input) }),
				error => ({ success: false, error }),
			),

		optional: () =>
			schemaFactory(
				input =>
					input === undefined && s.metadata.default === undefined
						? input
						: s.parse(input),
				{ ...s.metadata, optional: true },
			),

		nullable: () =>
			schemaFactory(input => (input === null ? input : s.parse(input)), {
				...s.metadata,
				nullable: true,
			}),

		default: value =>
			schemaFactory(
				input =>
					s.parse(
						input !== undefined
							? input
							: trycatch(
									() =>
										typeof value === "function"
											? (value as () => unknown)()
											: value,
									e => {
										throw new DefaultValueError(e);
									},
								),
					),
				{ ...s.metadata, default: value },
			),

		validate: (validator, message = "Validation failed") =>
			schemaFactory(input => {
				const val = s.parse(input);

				try {
					if (validator(val) === false)
						throw new CustomValidationError(message);
				} catch (error) {
					if (error instanceof SchemaValidationError) throw error;

					throw new CustomValidationError(message, error);
				}

				return val;
			}, s.metadata),

		meta: metadata =>
			schemaFactory(s.parse, {
				...s.metadata,
				...metadata,
			}),
	} as S;

	return s;
}

const present = <T>(value: T, check: (v: NonNullable<T>) => T): T =>
	value == null ? value : check(value);

function string(): StringSchema {
	function createStringSchema(
		parse: StringSchema["parse"],
		metadata: StringSchema["metadata"],
	): StringSchema {
		const s = schema<StringSchema>(
			parse,
			metadata,
			createStringSchema as typeof schema,
		);
		return Object.assign(s, {
			min: length =>
				createStringSchema(
					input =>
						present(s.parse(input), result => {
							if (result.length < length)
								throw new StringMinLengthError(length);
							return result;
						}),
					{
						...s.metadata,
						minLength: Math.max(s.metadata.minLength ?? 0, length),
					},
				),

			max: length =>
				createStringSchema(
					input =>
						present(s.parse(input), result => {
							if (result.length > length)
								throw new StringMaxLengthError(length);
							return result;
						}),
					{
						...s.metadata,
						maxLength: Math.min(
							s.metadata.maxLength ?? Infinity,
							length,
						),
					},
				),

			length: length => s.min(length).max(length),

			nonempty: () => s.min(1),

			regex: (
				pattern,
				message = "String does not match the required pattern",
			) =>
				createStringSchema(
					input =>
						present(s.parse(input), result => {
							// reset regex state
							pattern.lastIndex = 0;
							const matches = pattern.test(result);
							pattern.lastIndex = 0;

							if (!matches) {
								throw new InvalidFormatError(
									"string pattern",
									message,
								);
							}

							return result;
						}),
					{ ...s.metadata, pattern },
				),

			trim: () =>
				createStringSchema(
					input => present(s.parse(input), result => result.trim()),
					s.metadata,
				),
		} as StringSchema);
	}

	return createStringSchema(
		input => {
			if (typeof input !== "string")
				throw new InvalidTypeError(
					"string",
					receivedType(input),
					"Expected a string",
				);

			return input;
		},
		{ kind: "string" },
	);
}

function number(): NumberSchema {
	function createNumberSchema(
		parse: NumberSchema["parse"],
		metadata: NumberSchema["metadata"],
	): NumberSchema {
		const s = schema<NumberSchema>(
			parse,
			metadata,
			createNumberSchema as typeof schema,
		);

		return Object.assign(s, {
			min: (value, exclusive = false) => {
				const previous = s.metadata.minValue;
				const previousExclusive = s.metadata.minExclusive ?? false;

				const stronger =
					previous === undefined ||
					value > previous ||
					(value === previous && exclusive);

				const minValue = stronger ? value : previous;
				const minExclusive = stronger ? exclusive : previousExclusive;

				return createNumberSchema(
					input =>
						present(s.parse(input), result => {
							if (
								result < value ||
								(exclusive && result === value)
							)
								throw new NumberMinError(value, exclusive);

							return result;
						}),
					{
						...s.metadata,
						minValue,
						minExclusive,
					},
				);
			},

			max: (value: number, exclusive = false) => {
				const previous = s.metadata.maxValue;
				const previousExclusive = s.metadata.maxExclusive ?? false;

				const stronger =
					previous === undefined ||
					value < previous ||
					(value === previous && exclusive);

				const maxValue = stronger ? value : previous;
				const maxExclusive = stronger ? exclusive : previousExclusive;

				return createNumberSchema(
					input =>
						present(s.parse(input), result => {
							if (
								result > value ||
								(exclusive && result === value)
							)
								throw new NumberMaxError(value, exclusive);

							return result;
						}),
					{
						...s.metadata,
						maxValue,
						maxExclusive,
					},
				);
			},

			positive: () => s.min(0, true),

			nonnegative: () => s.min(0, false),

			int: () =>
				createNumberSchema(
					input =>
						present(s.parse(input), result => {
							if (!Number.isInteger(result))
								throw new NotIntegerError(result);

							return result;
						}),
					{
						...s.metadata,
						integer: true,
					},
				),
		} as NumberSchema);
	}

	return createNumberSchema(
		input => {
			if (typeof input === "string") {
				const trimmed = input.trim();

				input = Number(trimmed);

				if (trimmed.length == 0 || Number.isNaN(input))
					throw new InvalidFormatError("number", "Expected a number");
			}

			if (typeof input !== "number")
				throw new InvalidTypeError(
					"number",
					receivedType(input),
					"Expected a number",
				);

			if (!Number.isFinite(input)) {
				throw new InvalidNumberError(input);
			}

			return input;
		},
		{ kind: "number" },
	);
}

function boolean(): BooleanSchema {
	return schema<BooleanSchema>(
		input => {
			switch (
				typeof input == "string" ? input.toLowerCase().trim() : input
			) {
				case true:
				case "true":
				case "t":
				case "yes":
				case "y":
				case "1":
					return true;
				case false:
				case "false":
				case "f":
				case "no":
				case "n":
				case "0":
					return false;
				default:
					throw new InvalidTypeError(
						"boolean",
						receivedType(input),
						"Expected a boolean",
					);
			}
		},
		{ kind: "boolean" },
	);
}

function parseTemporal<
	T extends "date" | "datetime" | "time",
	D = {
		date: PlainDate;
		time: PlainTime;
		datetime: PlainDateTime;
	}[T],
>(input: unknown, kind: T): D {
	const c = {
		date: Temporal.PlainDate,
		time: Temporal.PlainTime,
		datetime: Temporal.PlainDateTime,
	}[kind];

	if (input instanceof c) return input as D;

	if (typeof input !== "string")
		throw new InvalidTypeError(
			`${kind} or a ${kind} string`,
			receivedType(input),
			`Expected ${kind} or a ${kind} string`,
		);

	if (input.length === 0)
		throw new InvalidFormatError(
			kind,
			`Could not parse input into ${kind}`,
		);

	const dateFrom = trycatch(
		() => c.from(input),
		() => undefined,
	);
	if (dateFrom) return dateFrom as D;

	const parse = parseNatural(input);
	if (!parse || parse.kind !== kind)
		throw new InvalidFormatError(
			kind,
			`Could not parse input into ${kind}`,
		);

	return parse.value as D;
}

function date(): DateSchema {
	return schema(input => parseTemporal(input, "date"), {
		kind: "date",
	}) as DateSchema;
}

function datetime(): DateTimeSchema {
	return schema(input => parseTemporal(input, "datetime"), {
		kind: "datetime",
	}) as DateTimeSchema;
}

function time(): TimeSchema {
	return schema(input => parseTemporal(input, "time"), {
		kind: "time",
	}) as TimeSchema;
}

function literal<const T extends LiteralValue>(value: T): LiteralSchema<T> {
	return schema<LiteralSchema<T>>(
		input => {
			if (input !== value) throw new InvalidLiteralError(value, input);

			return value;
		},
		{ kind: "literal", value },
	);
}

function enumeration<const T extends EnumValue[]>(
	values: T,
): EnumSchema<T[number]> {
	return schema(
		input => {
			if (
				(typeof input !== "number" && typeof input !== "string") ||
				!values.includes(input)
			)
				throw new InvalidEnumValueError(values, input);

			return input as T[number];
		},
		{ kind: "enum", values: [...values] },
	);
}

function unknown(): Schema<unknown> {
	return schema(input => input, { kind: "unknown" });
}

function nullSchema(): Schema<null> {
	return schema(
		input => {
			if (input !== null)
				throw new InvalidTypeError(
					"null",
					receivedType(input),
					"Expected null",
				);

			return null;
		},
		{ kind: "null" },
	);
}

function voidSchema(): VoidSchema {
	// TODO remove default method
	// the type system already doesn't allow this, but still
	return schema(
		input => {
			if (input !== undefined)
				throw new InvalidTypeError(
					"void",
					receivedType(input),
					"Expected void",
				);

			return;
		},
		{ kind: "void" },
	);
}

function undefinedSchema(): Schema<undefined> {
	return schema(
		input => {
			if (input !== undefined)
				throw new InvalidTypeError(
					"undefined",
					receivedType(input),
					"Expected undefined",
				);

			return;
		},
		{ kind: "undefined" },
	);
}

function object<const S extends Shape>(
	shape: S,
	unknownKeys: UnknownKeys = "reject",
): ObjectSchema<S> {
	// genuinely some bullshit
	function createObjectSchema(
		parse: ObjectSchema<S>["parse"],
		metadata: ObjectSchema<S>["metadata"],
		reshapable: boolean,
	): ObjectSchema<S> {
		const s = schema<ObjectSchema<S>>(parse, metadata, ((
			nextParse: ObjectSchema<S>["parse"],
			nextMetadata: ObjectSchema<S>["metadata"],
		) =>
			createObjectSchema(
				nextParse,
				nextMetadata,
				false,
			)) as typeof schema);

		const { optional, nullable, meta } = s;

		const keepReshapable = (next: ObjectSchema<S>) =>
			createObjectSchema(next.parse, next.metadata, reshapable);

		const rebuild = <N extends Shape>(next: N, mode = unknownKeys) => {
			if (!reshapable)
				throw new Error(
					"Object shape modifiers must come before default() and validate()",
				);

			const { title, description } = s.metadata;
			let result = object(next, mode).meta({ title, description });
			if (s.metadata.optional) result = result.optional();
			if (s.metadata.nullable) result = result.nullable();

			return result;
		};

		return Object.assign(s, {
			optional: () => keepReshapable(optional()),
			nullable: () => keepReshapable(nullable()),
			meta: (annotations: SchemaAnnotations) =>
				keepReshapable(meta(annotations)),

			extend<E extends Shape>(extension: E) {
				return rebuild({ ...shape, ...extension }, unknownKeys);
			},

			pick<K extends keyof S>(keys: readonly K[]) {
				const selected = Object.fromEntries(
					keys.map(key => [key, shape[key]]),
				) as Pick<S, K>;

				return rebuild(selected, unknownKeys);
			},

			omit<K extends keyof S>(keys: readonly K[]) {
				const omitted = new Set<PropertyKey>(keys);
				const selected = Object.fromEntries(
					Object.entries(shape).filter(([key]) => !omitted.has(key)),
				) as Omit<S, K>;

				return rebuild(selected, unknownKeys);
			},

			partial() {
				const partialShape = Object.fromEntries(
					Object.entries(shape).map(([key, value]) => [
						key,
						value.optional(),
					]),
				);

				return rebuild(partialShape, unknownKeys);
			},

			strict() {
				return rebuild(shape, "reject");
			},

			strip() {
				return rebuild(shape, "strip");
			},

			passthrough() {
				return rebuild(shape, "passthrough");
			},
		});
	}

	return createObjectSchema(
		input => {
			if (!isPlainObject(input)) {
				throw new InvalidTypeError(
					"object",
					receivedType(input),
					"Expected an object",
				);
			}

			const source = input;
			const output: Record<string, unknown> = {};

			for (const key of Object.keys(shape)) {
				const parsed = withPath(key, () =>
					shape[key]!.parse(
						Object.hasOwn(source, key) ? source[key] : undefined,
					),
				);

				defineOwn(output, key, parsed);
			}

			for (const key of Object.keys(source)) {
				if (Object.hasOwn(shape, key)) continue;

				if (unknownKeys === "reject") {
					throw new UnknownKeyError(key);
				}

				if (unknownKeys === "passthrough") {
					defineOwn(output, key, source[key]);
				}
			}

			return output as ObjectOutput<S>;
		},
		{ kind: "object", shape, unknownKeys },
		true,
	);
}

function array<S extends Schema>(item: S): ArraySchema<Infer<S>> {
	function createArraySchema(
		parse: ArraySchema<Infer<S>>["parse"],
		metadata: ArraySchema<Infer<S>>["metadata"],
	): ArraySchema<Infer<S>> {
		const s = schema<ArraySchema<Infer<S>>>(
			parse,
			metadata,
			createArraySchema as typeof schema,
		);

		return Object.assign(s, {
			min: length =>
				createArraySchema(
					input =>
						present(s.parse(input), result => {
							if (result.length < length)
								throw new ArrayMinLengthError(length);
							return result;
						}),
					{
						...s.metadata,
						minLength: Math.max(s.metadata.minLength ?? 0, length),
					},
				),
			max: length =>
				createArraySchema(
					input =>
						present(s.parse(input), result => {
							if (result.length > length)
								throw new ArrayMaxLengthError(length);
							return result;
						}),
					{
						...s.metadata,
						maxLength: Math.min(
							s.metadata.maxLength ?? Infinity,
							length,
						),
					},
				),
			length: length => s.min(length).max(length),
		} as ArraySchema<Infer<S>>);
	}

	return createArraySchema(
		input => {
			if (!Array.isArray(input))
				throw new InvalidTypeError(
					"array",
					receivedType(input),
					"Expected an array",
				);

			const output: Infer<S>[] = [];

			for (let i = 0; i < input.length; i++)
				output.push(
					withPath(i, () => item.parse(input[i])) as Infer<S>,
				);

			return output;
		},
		{ kind: "array", item: item as Schema<Infer<S>> },
	);
}

function record<S extends Schema>(valueSchema: S): RecordSchema<Infer<S>> {
	return schema(
		input => {
			if (!isPlainObject(input)) {
				throw new InvalidTypeError(
					"record",
					receivedType(input),
					"Expected a record",
				);
			}

			const output: Record<string, Infer<S>> = {};

			for (const [key, value] of Object.entries(input)) {
				const parsed = withPath(key, () => valueSchema.parse(value));

				defineOwn(output, key, parsed);
			}

			return output;
		},
		{ kind: "record", valueSchema: valueSchema as Schema<Infer<S>> },
	);
}

function tuple<const S extends readonly Schema[]>(items: S): TupleSchema<S> {
	return schema(
		input => {
			if (!Array.isArray(input)) {
				throw new InvalidTypeError(
					"array",
					receivedType(input),
					"Expected an array",
				);
			}

			if (input.length !== items.length) {
				throw new TupleLengthError(items.length, input.length);
			}

			return items.map((item, index) =>
				withPath(index, () => item.parse(input[index])),
			) as TupleOutput<S>;
		},
		{ kind: "tuple", items },
	);
}

function union<const S extends readonly Schema[]>(schemas: S): UnionSchema<S> {
	return schema<UnionSchema<S>>(
		(input => {
			let lastError: SchemaValidationError | undefined;

			for (const schema of schemas) {
				try {
					return schema.parse(input);
				} catch (error) {
					if (!(error instanceof SchemaValidationError)) {
						throw error;
					}

					lastError = error;
				}
			}

			throw new UnionError(lastError);
		}) as UnionSchema<S>["parse"],
		{
			kind: "union",
			schemas,
		},
	);
}

function lazy<T>(getter: () => Schema<T>): LazySchema<T> {
	let cached: Schema<T> | undefined;

	return schema(
		input => {
			cached ??= getter();
			return cached.parse(input);
		},
		{ kind: "lazy", getter },
	);
}

export const s = {
	string,
	number,
	boolean,

	date,
	datetime,
	time,

	literal,
	enum: enumeration,

	object,
	record,

	array,
	tuple,

	union,

	unknown,
	null: nullSchema,
	void: voidSchema,
	undefined: undefinedSchema,

	lazy,

	json: (): Schema<JsonValue> =>
		s.lazy(() =>
			s.union([
				s.string(),
				s.number(),
				s.boolean(),
				s.null(),
				s.array(s.json()),
				s.record(s.json()),
			]),
		),
};
