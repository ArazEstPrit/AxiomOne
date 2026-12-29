import { describe, it } from "node:test";
import {
	deepStrictEqual,
	doesNotThrow,
	notStrictEqual,
	ok,
	strictEqual,
	throws,
} from "node:assert";
import { s } from "./schema.ts";
import {
	ArrayMaxLengthError,
	ArrayMinLengthError,
	CustomValidationError,
	DefaultValueError,
	InvalidEnumValueError,
	InvalidFormatError,
	InvalidLiteralError,
	InvalidNumberError,
	InvalidTypeError,
	InvalidValueError,
	NumberMaxError,
	NumberMinError,
	NotIntegerError,
	SchemaValidationError,
	StringMaxLengthError,
	StringMinLengthError,
	TupleLengthError,
	UnionError,
	UnknownKeyError,
} from "./errors.ts";
import type { Schema } from "./types.ts";

type ErrorConstructor<T extends SchemaValidationError> = new (
	...args: any[]
) => T;

function expectError<T extends SchemaValidationError>(
	fn: () => unknown,
	ErrorType: ErrorConstructor<T>,
	message?: string | RegExp,
): T {
	let caught: unknown;

	try {
		fn();
	} catch (error) {
		caught = error;
	}

	if (!(caught instanceof ErrorType)) {
		const received =
			caught instanceof Error
				? `${caught.constructor.name}: ${caught.message}`
				: String(caught ?? "nothing was thrown");
		throw new Error(`Expected ${ErrorType.name}, received ${received}`);
	}

	if (typeof message === "string") {
		strictEqual(caught.message, message);
	} else if (message instanceof RegExp) {
		ok(
			message.test(caught.message),
			`Unexpected error message: ${caught.message}`,
		);
	}

	return caught as T;
}

describe("Utils.Schema", () => {
	describe("base", () => {
		it("should expose the schema kind through metadata", () => {
			strictEqual(s.string().metadata.kind, "string");
			strictEqual(s.number().metadata.kind, "number");
			strictEqual(s.boolean().metadata.kind, "boolean");
			strictEqual(s.date().metadata.kind, "date");
			strictEqual(s.datetime().metadata.kind, "datetime");
			strictEqual(s.time().metadata.kind, "time");
			strictEqual(s.literal("x").metadata.kind, "literal");
			strictEqual(s.enum(["x"]).metadata.kind, "enum");
			strictEqual(s.object({}).metadata.kind, "object");
			strictEqual(s.array(s.string()).metadata.kind, "array");
			strictEqual(s.record(s.string()).metadata.kind, "record");
			strictEqual(s.tuple([]).metadata.kind, "tuple");
			strictEqual(s.union([s.string()]).metadata.kind, "union");
			strictEqual(s.unknown().metadata.kind, "unknown");
			strictEqual(s.null().metadata.kind, "null");
			strictEqual(s.lazy(() => s.string()).metadata.kind, "lazy");
		});

		it("should throw a typed error for invalid input", () => {
			const error = expectError(
				() => s.string().parse(123),
				InvalidTypeError,
				"Expected a string",
			);
			strictEqual(error.expected, "string");
			strictEqual(error.received, "number");
			strictEqual(error.name, "InvalidTypeError");
			ok(error instanceof SchemaValidationError);
		});

		it("should attach a title and description with meta()", () => {
			const schema = s.string().meta({
				title: "Username",
				description: "A public display name",
			});

			deepStrictEqual(schema.metadata, {
				kind: "string",
				title: "Username",
				description: "A public display name",
			});
			strictEqual(schema.parse("alice"), "alice");
			expectError(() => schema.parse(123), InvalidTypeError);
		});

		it("should merge annotations across repeated meta() calls", () => {
			const schema = s
				.string()
				.meta({ title: "Name" })
				.meta({ description: "A person's name" });

			deepStrictEqual(schema.metadata, {
				kind: "string",
				title: "Name",
				description: "A person's name",
			});
		});

		it("should not mutate the original schema when adding modifier", () => {
			const original = s.string();
			const annotated = original.meta({ title: "Name" });
			const optional = annotated.optional();

			notStrictEqual(original, annotated);
			notStrictEqual(annotated, optional);
			strictEqual(original.metadata.title, undefined);
			strictEqual(annotated.metadata.title, "Name");
			strictEqual(optional.metadata.optional, true);
			strictEqual(annotated.metadata.optional, undefined);
		});

		describe(".safeParse()", () => {
			it("should return successful parse result", () => {
				deepStrictEqual(s.string().min(3).safeParse("asd"), {
					success: true,
					result: "asd",
				});
			});

			it("should return unsuccessful parse error", () => {
				const res = s.number().min(3).safeParse(2);
				ok(!res.success);
				ok(res.error instanceof SchemaValidationError);
			});
		});

		describe(".optional()", () => {
			it("should accept undefined", () => {
				strictEqual(s.string().optional().parse(undefined), undefined);
			});

			it("should still validate defined values", () => {
				strictEqual(s.string().optional().parse("hello"), "hello");
				expectError(
					() => s.string().optional().parse(123),
					InvalidTypeError,
				);
			});

			it("should preserve metadata", () => {
				const schema = s
					.string()
					.min(3)
					.meta({ title: "Name" })
					.optional();

				strictEqual(schema.metadata.kind, "string");
				strictEqual(schema.metadata.minLength, 3);
				strictEqual(schema.metadata.title, "Name");
			});

			it("should compose with nullable()", () => {
				const schema = s.string().optional().nullable();

				strictEqual(schema.parse(undefined), undefined);
				strictEqual(schema.parse(null), null);
				strictEqual(schema.parse("hello"), "hello");
				expectError(() => schema.parse(123), InvalidTypeError);
			});
		});

		describe(".nullable()", () => {
			it("should accept null", () => {
				strictEqual(s.string().nullable().parse(null), null);
			});

			it("should still validate non-null values", () => {
				strictEqual(s.string().nullable().parse("hello"), "hello");
				expectError(
					() => s.string().nullable().parse(123),
					InvalidTypeError,
				);
			});
		});

		describe(".default()", () => {
			it("should use the default when input is undefined", () => {
				strictEqual(
					s.string().default("fallback").parse(undefined),
					"fallback",
				);
			});

			it("should not replace an explicitly supplied value", () => {
				strictEqual(
					s.string().default("fallback").parse("provided"),
					"provided",
				);
			});

			it("should invoke a default factory only when a value is missing", () => {
				let calls = 0;
				const schema = s.string().default(() => {
					calls++;
					return "generated";
				});

				strictEqual(schema.parse("provided"), "provided");
				strictEqual(calls, 0);
				strictEqual(schema.parse(undefined), "generated");
				strictEqual(calls, 1);
			});

			it("should parse the default through the original schema", () => {
				const schema = s
					.string()
					.min(3)
					.default(() => "x");
				expectError(
					() => schema.parse(undefined),
					StringMinLengthError,
				);
			});

			it("should wrap default factory exceptions and preserve their cause", () => {
				const cause = new Error("factory failed");
				const schema = s.string().default(() => {
					throw cause;
				});

				const error = expectError(
					() => schema.parse(undefined),
					DefaultValueError,
				);
				strictEqual(error.cause, cause);
			});

			it("should not apply a default to null", () => {
				strictEqual(
					s.string().nullable().default("fallback").parse(null),
					null,
				);
			});

			it("should apply defaults no matter decorator ordering", () => {
				strictEqual(
					s.string().optional().default("fallback").parse(undefined),
					"fallback",
				);
				strictEqual(
					s.string().default("fallback").optional().parse(undefined),
					"fallback",
				);
			});

			it("should allow type-specific modifiers after default()", () => {
				const schema = s.string().default("alice").min(3);

				strictEqual(schema.parse(undefined), "alice");
				strictEqual(schema.parse("bob"), "bob");
				expectError(() => schema.parse("ab"), StringMinLengthError);
			});

			it("should keep defaults through partial()", () => {
				deepStrictEqual(
					s
						.object({ n: s.number().default(1) })
						.partial()
						.parse({}),
					{ n: 1 },
				);
			});

			it("should keep defaults through modifiers", () => {
				const schema = s
					.string()
					.default("x")
					.nullable()
					.meta({})
					.optional();
				strictEqual(schema.parse(undefined), "x");
			});
		});

		describe(".validate()", () => {
			it("should accept values when the validator returns true", () => {
				strictEqual(
					s
						.number()
						.validate(value => value > 0)
						.parse(1),
					1,
				);
			});

			it("should accept values when the validator returns void", () => {
				const schema = s.number().validate(value => {
					void value;
				});
				strictEqual(schema.parse(1), 1);
			});

			it("should reject values when the validator returns false", () => {
				const error = expectError(
					() =>
						s
							.number()
							.validate(value => value > 0, "Must be positive")
							.parse(-1),
					CustomValidationError,
					"Must be positive",
				);
				strictEqual(error instanceof InvalidValueError, false);
			});

			it("should convert unexpected validator errors and preserve cause", () => {
				const cause = new Error("validator crashed");
				const schema = s.string().validate(() => {
					throw cause;
				}, "Custom validation failed");

				const error = expectError(
					() => schema.parse("hello"),
					CustomValidationError,
					"Custom validation failed",
				);
				strictEqual(error.cause, cause);
			});

			it("should preserve SchemaValidationError thrown by the validator", () => {
				const original = new InvalidValueError("Rejected directly");
				const schema = s.string().validate(() => {
					throw original;
				});

				let caught: unknown;
				try {
					schema.parse("hello");
				} catch (error) {
					caught = error;
				}
				strictEqual(caught, original);
			});

			it("should skip validation when optional input is undefined", () => {
				let calls = 0;
				const schema = s
					.string()
					.validate(() => {
						calls++;
						return false;
					})
					.optional();

				strictEqual(schema.parse(undefined), undefined);
				strictEqual(calls, 0);
			});

			it("should allow another type-specific modifier after validate()", () => {
				const schema = s
					.string()
					.validate(value => value.length > 0)
					.min(3);

				strictEqual(schema.parse("abc"), "abc");
				expectError(() => schema.parse("ab"), StringMinLengthError);
			});
		});

		it("should preserve type-specific methods after meta()", () => {
			const schema = s.string().meta({ title: "Name" }).min(3);

			strictEqual(schema.parse("abc"), "abc");
			expectError(() => schema.parse("ab"), StringMinLengthError);
		});

		it("should allow constraints after optional() and nullable()", () => {
			strictEqual(
				s.string().optional().min(3).parse(undefined),
				undefined,
			);
			strictEqual(s.number().nullable().int().parse(null), null);
			strictEqual(
				s.string().optional().trim().parse(undefined),
				undefined,
			);
		});
	});

	describe(".string()", () => {
		it("should accept strings, including the empty string", () => {
			strictEqual(s.string().parse("hello"), "hello");
			strictEqual(s.string().parse(""), "");
		});

		it("should reject non-string values with InvalidTypeError", () => {
			for (const value of [123, true, false, null, undefined, {}, []]) {
				expectError(
					() => s.string().parse(value),
					InvalidTypeError,
					"Expected a string",
				);
			}
		});

		it("should enforce a minimum length", () => {
			const schema = s.string().min(3);

			strictEqual(schema.metadata.minLength, 3);
			strictEqual(schema.parse("abc"), "abc");
			strictEqual(schema.parse("abcd"), "abcd");
			const error = expectError(
				() => schema.parse("ab"),
				StringMinLengthError,
			);
			strictEqual(error.minimum, 3);
		});

		it("should enforce a maximum length", () => {
			const schema = s.string().max(3);

			strictEqual(schema.metadata.maxLength, 3);
			strictEqual(schema.parse("abc"), "abc");
			const error = expectError(
				() => schema.parse("abcd"),
				StringMaxLengthError,
			);
			strictEqual(error.maximum, 3);
		});

		it("should chain min() and max()", () => {
			const schema = s.string().min(2).max(4);

			strictEqual(schema.metadata.minLength, 2);
			strictEqual(schema.metadata.maxLength, 4);
			strictEqual(schema.parse("abc"), "abc");
			expectError(() => schema.parse("a"), StringMinLengthError);
			expectError(() => schema.parse("abcde"), StringMaxLengthError);
		});

		it("should retain the strictest minimum when min() is repeated", () => {
			const schema = s.string().min(3).min(5);

			strictEqual(schema.metadata.minLength, 5);
			strictEqual(schema.parse("12345"), "12345");
			expectError(() => schema.parse("1234"), StringMinLengthError);
		});

		it("should retain the strictest maximum when max() is repeated", () => {
			const schema = s.string().max(8).max(6);

			strictEqual(schema.metadata.maxLength, 6);
			strictEqual(schema.parse("123456"), "123456");
			expectError(() => schema.parse("1234567"), StringMaxLengthError);
		});

		it("should not weaken an existing minimum", () => {
			const schema = s.string().min(5).min(3);

			strictEqual(schema.metadata.minLength, 5);
			expectError(() => schema.parse("1234"), StringMinLengthError);
		});

		it("should not weaken an existing maximum", () => {
			const schema = s.string().max(5).max(8);

			strictEqual(schema.metadata.maxLength, 5);
			expectError(() => schema.parse("123456"), StringMaxLengthError);
		});

		it("should enforce an exact length", () => {
			const schema = s.string().length(3);

			strictEqual(schema.metadata.minLength, 3);
			strictEqual(schema.metadata.maxLength, 3);
			strictEqual(schema.parse("abc"), "abc");
			expectError(() => schema.parse("ab"), StringMinLengthError);
			expectError(() => schema.parse("abcd"), StringMaxLengthError);
		});

		it("should enforce nonempty strings", () => {
			strictEqual(s.string().nonempty().parse("a"), "a");
			expectError(
				() => s.string().nonempty().parse(""),
				StringMinLengthError,
			);
		});

		it("should validate a regular expression", () => {
			const schema = s.string().regex(/^[a-z]+$/);

			strictEqual(schema.metadata.pattern?.source, "^[a-z]+$");
			strictEqual(schema.parse("hello"), "hello");
			expectError(() => schema.parse("hello123"), InvalidFormatError);
		});

		it("should use a custom regular-expression error message", () => {
			const schema = s
				.string()
				.regex(/^[a-z]+$/, "Only lowercase letters are allowed");
			expectError(
				() => schema.parse("Hello123"),
				InvalidFormatError,
				"Only lowercase letters are allowed",
			);
		});

		it("should safely reuse global regular expressions", () => {
			const schema = s.string().regex(/[a-z]+/g);

			strictEqual(schema.parse("abc"), "abc");
			strictEqual(schema.parse("def"), "def");
		});

		it("should safely reuse sticky regular expressions", () => {
			const schema = s.string().regex(/[a-z]+/y);

			strictEqual(schema.parse("abc"), "abc");
			strictEqual(schema.parse("def"), "def");
		});

		it("should apply multiple regex constraints", () => {
			const schema = s
				.string()
				.regex(/^[a-z]+$/)
				.regex(/^.{3,}$/);

			strictEqual(schema.parse("hello"), "hello");
			expectError(() => schema.parse("ab"), InvalidFormatError);
			expectError(() => schema.parse("ABC"), InvalidFormatError);
		});

		it("should trim leading and trailing whitespace", () => {
			strictEqual(s.string().trim().parse("  hello  "), "hello");
			strictEqual(s.string().trim().parse("\n hello\t"), "hello");
		});

		it("should apply trim before a following minimum constraint", () => {
			strictEqual(s.string().trim().min(3).parse("  abc  "), "abc");
			expectError(
				() => s.string().trim().min(3).parse("  ab  "),
				StringMinLengthError,
			);
		});

		it("should preserve the order of min() and trim() transformations", () => {
			// min() validates the original input before trim() transforms it.
			strictEqual(s.string().min(3).trim().parse(" ab "), "ab");
			expectError(
				() => s.string().min(3).trim().parse("ab"),
				StringMinLengthError,
			);

			expectError(
				() => s.string().trim().min(3).parse("  ab   "),
				StringMinLengthError,
			);
		});

		it("should not mutate the original schema when adding constraints", () => {
			const original = s.string();
			const constrained = original.min(3);

			notStrictEqual(original, constrained);
			strictEqual(original.metadata.minLength, undefined);
			strictEqual(original.parse("a"), "a");
			expectError(() => constrained.parse("a"), StringMinLengthError);
		});
	});

	describe(".number()", () => {
		it("should accept finite numbers", () => {
			strictEqual(s.number().parse(0), 0);
			strictEqual(s.number().parse(-12.5), -12.5);
			strictEqual(s.number().parse(Number.MAX_VALUE), Number.MAX_VALUE);
		});

		it("should coerce valid numeric strings", () => {
			strictEqual(s.number().parse("124"), 124);
			strictEqual(s.number().parse("12.6"), 12.6);
			strictEqual(s.number().parse(" 12.6 "), 12.6);
			strictEqual(s.number().parse("+12"), 12);
			strictEqual(s.number().parse("-.5"), -0.5);
			strictEqual(s.number().parse("1e3"), 1000);
			strictEqual(s.number().parse("1.25E-2"), 0.0125);
		});

		it("should reject malformed numeric strings as format errors", () => {
			for (const input of [
				"",
				"   ",
				"lol",
				"123abc",
				"1,000",
				"1e",
				"--1",
			]) {
				expectError(() => s.number().parse(input), InvalidFormatError);
			}
		});

		it("should distinguish invalid types from non-finite numbers", () => {
			for (const value of [true, false, null, undefined, {}, []]) {
				expectError(() => s.number().parse(value), InvalidTypeError);
			}

			for (const value of [NaN, Infinity, -Infinity]) {
				expectError(() => s.number().parse(value), InvalidNumberError);
			}
		});

		it("should enforce an inclusive minimum", () => {
			const schema = s.number().min(5);

			strictEqual(schema.metadata.minValue, 5);
			strictEqual(schema.metadata.minExclusive, false);
			strictEqual(schema.parse(5), 5);
			const error = expectError(() => schema.parse(4), NumberMinError);
			strictEqual(error.minimum, 5);
			strictEqual(error.exclusive, false);
		});

		it("should enforce an exclusive minimum", () => {
			const schema = s.number().min(5, true);

			strictEqual(schema.metadata.minValue, 5);
			strictEqual(schema.metadata.minExclusive, true);
			strictEqual(schema.parse(6), 6);
			const error = expectError(() => schema.parse(5), NumberMinError);
			strictEqual(error.minimum, 5);
			strictEqual(error.exclusive, true);
		});

		it("should enforce an inclusive maximum", () => {
			const schema = s.number().max(5);

			strictEqual(schema.metadata.maxValue, 5);
			strictEqual(schema.metadata.maxExclusive, false);
			strictEqual(schema.parse(5), 5);
			const error = expectError(() => schema.parse(6), NumberMaxError);
			strictEqual(error.maximum, 5);
			strictEqual(error.exclusive, false);
		});

		it("should enforce an exclusive maximum", () => {
			const schema = s.number().max(5, true);

			strictEqual(schema.metadata.maxValue, 5);
			strictEqual(schema.metadata.maxExclusive, true);
			strictEqual(schema.parse(4), 4);
			const error = expectError(() => schema.parse(5), NumberMaxError);
			strictEqual(error.maximum, 5);
			strictEqual(error.exclusive, true);
		});

		it("should support positive() and nonnegative()", () => {
			strictEqual(s.number().positive().parse(1), 1);
			expectError(() => s.number().positive().parse(0), NumberMinError);
			strictEqual(s.number().nonnegative().parse(0), 0);
			expectError(
				() => s.number().nonnegative().parse(-1),
				NumberMinError,
			);
		});

		it("should reject negative zero for positive()", () => {
			expectError(() => s.number().positive().parse(-0), NumberMinError);
		});

		it("should enforce integer values with int()", () => {
			const schema = s.number().int();

			strictEqual(schema.metadata.integer, true);
			strictEqual(schema.parse(3), 3);
			expectError(() => schema.parse(3.5), NotIntegerError);
		});

		it("should support chaining constraints", () => {
			const schema = s.number().min(2).max(5);

			strictEqual(schema.metadata.minValue, 2);
			strictEqual(schema.metadata.maxValue, 5);
			strictEqual(schema.parse(3), 3);
			expectError(() => schema.parse(1), NumberMinError);
			expectError(() => schema.parse(6), NumberMaxError);
		});

		it("should retain the strictest bounds when constraints are repeated", () => {
			const schema = s.number().min(2).min(4).max(10).max(8);

			strictEqual(schema.metadata.minValue, 4);
			strictEqual(schema.metadata.maxValue, 8);
			strictEqual(schema.parse(5), 5);
			expectError(() => schema.parse(3), NumberMinError);
			expectError(() => schema.parse(9), NumberMaxError);
		});

		it("should preserve an exclusive minimum when an equal inclusive bound follows", () => {
			const schema = s.number().min(5, true).min(5, false);

			strictEqual(schema.metadata.minValue, 5);
			strictEqual(schema.metadata.minExclusive, true);
			expectError(() => schema.parse(5), NumberMinError);
		});

		it("should upgrade an equal inclusive minimum to exclusive", () => {
			const schema = s.number().min(5, false).min(5, true);

			strictEqual(schema.metadata.minExclusive, true);
			expectError(() => schema.parse(5), NumberMinError);
		});

		it("should preserve an exclusive maximum when an equal inclusive bound follows", () => {
			const schema = s.number().max(5, true).max(5, false);

			strictEqual(schema.metadata.maxValue, 5);
			strictEqual(schema.metadata.maxExclusive, true);
			expectError(() => schema.parse(5), NumberMaxError);
		});

		it("should upgrade an equal inclusive maximum to exclusive", () => {
			const schema = s.number().max(5, false).max(5, true);

			strictEqual(schema.metadata.maxExclusive, true);
			expectError(() => schema.parse(5), NumberMaxError);
		});

		it("should not mutate the original schema when adding a constraint", () => {
			const original = s.number();
			const constrained = original.max(10);

			notStrictEqual(original, constrained);
			strictEqual(original.metadata.maxValue, undefined);
			strictEqual(original.parse(100), 100);
			expectError(() => constrained.parse(100), NumberMaxError);
		});
	});

	describe(".boolean()", () => {
		it("should accept true and false", () => {
			strictEqual(s.boolean().parse(true), true);
			strictEqual(s.boolean().parse(false), false);
		});

		it("should coerce supported string boolean values", () => {
			for (const input of [
				"yes",
				"YES",
				"true",
				"t",
				"y",
				"1",
				" true ",
			]) {
				strictEqual(s.boolean().parse(input), true);
			}
			for (const input of [
				"no",
				"NO",
				"false",
				"f",
				"n",
				"0",
				" false ",
			]) {
				strictEqual(s.boolean().parse(input), false);
			}
		});

		it("should reject unsupported values with InvalidTypeError", () => {
			for (const value of [
				0,
				1,
				null,
				undefined,
				{},
				[],
				"on",
				"off",
				"maybe",
			]) {
				expectError(
					() => s.boolean().parse(value),
					InvalidTypeError,
					"Expected a boolean",
				);
			}
		});
	});

	describe(".date()", () => {
		it("should parse an ISO date string into Temporal.PlainDate", () => {
			const result = s.date().parse("2024-02-29");

			ok(result instanceof Temporal.PlainDate);
			strictEqual(result.toString(), "2024-02-29");
		});

		it("should accept an existing Temporal.PlainDate unchanged", () => {
			const value = Temporal.PlainDate.from("2024-02-29");
			strictEqual(s.date().parse(value), value);
		});

		it("should accept natural language dates", () => {
			doesNotThrow(() => s.date().parse("next tuesday"));
		});

		it("should reject invalid date strings with InvalidFormatError", () => {
			expectError(() => s.date().parse("not a date"), InvalidFormatError);
			expectError(() => s.date().parse("2024-02-30"), InvalidFormatError);
		});

		it("should reject other Temporal types with InvalidTypeError", () => {
			expectError(
				() => s.date().parse(Temporal.PlainTime.from("12:00")),
				InvalidTypeError,
			);
			expectError(() => s.date().parse(123), InvalidTypeError);
		});

		it("should reject an empty string as an invalid format", () => {
			expectError(() => s.date().parse(""), InvalidFormatError);
		});
	});

	describe(".datetime()", () => {
		it("should parse an ISO datetime string into Temporal.PlainDateTime", () => {
			const result = s.datetime().parse("2024-02-29T12:30:45");

			ok(result instanceof Temporal.PlainDateTime);
			strictEqual(result.toString(), "2024-02-29T12:30:45");
		});

		it("should accept an existing Temporal.PlainDateTime unchanged", () => {
			const value = Temporal.PlainDateTime.from("2024-02-29T12:30:45");
			strictEqual(s.datetime().parse(value), value);
		});

		it("should accept natural language datetimes", () => {
			doesNotThrow(() => s.datetime().parse("next tuesday at 3pm"));
		});

		it("should reject invalid datetime strings with InvalidFormatError", () => {
			expectError(
				() => s.datetime().parse("not a datetime"),
				InvalidFormatError,
			);
		});

		it("should reject other Temporal types with InvalidTypeError", () => {
			expectError(
				() => s.datetime().parse(Temporal.PlainDate.from("2024-02-29")),
				InvalidTypeError,
			);
			expectError(() => s.datetime().parse(123), InvalidTypeError);
		});
	});

	describe(".time()", () => {
		it("should parse an ISO time string into Temporal.PlainTime", () => {
			const result = s.time().parse("12:30:45.123");

			ok(result instanceof Temporal.PlainTime);
			strictEqual(result.toString(), "12:30:45.123");
		});

		it("should accept an existing Temporal.PlainTime unchanged", () => {
			const value = Temporal.PlainTime.from("12:30:45");
			strictEqual(s.time().parse(value), value);
		});

		it("should accept natural language times", () => {
			doesNotThrow(() => s.time().parse("noon"));
		});

		it("should reject invalid time strings with InvalidFormatError", () => {
			expectError(() => s.time().parse("not a time"), InvalidFormatError);
		});

		it("should reject other Temporal types with InvalidTypeError", () => {
			expectError(
				() => s.time().parse(Temporal.PlainDate.from("2024-02-29")),
				InvalidTypeError,
			);
			expectError(() => s.time().parse(123), InvalidTypeError);
		});
	});

	describe(".literal()", () => {
		it("should accept the configured literal", () => {
			strictEqual(s.literal("active").parse("active"), "active");
			strictEqual(s.literal(42).parse(42), 42);
			strictEqual(s.literal(true).parse(true), true);
			strictEqual(s.literal(null).parse(null), null);
		});

		it("should reject values that differ from the literal", () => {
			const error = expectError(
				() => s.literal("active").parse("inactive"),
				InvalidLiteralError,
			);
			strictEqual(error.expected, "active");
			strictEqual(error.received, "inactive");
			expectError(() => s.literal(1).parse("1"), InvalidLiteralError);
			expectError(() => s.literal(false).parse(0), InvalidLiteralError);
		});

		it("should expose the literal value through metadata", () => {
			strictEqual(s.literal("ready").metadata.value, "ready");
		});
	});

	describe(".enum()", () => {
		it("should accept one of the configured string values", () => {
			strictEqual(
				s.enum(["red", "green", "blue"]).parse("green"),
				"green",
			);
		});

		it("should reject values outside the configured set", () => {
			const error = expectError(
				() => s.enum(["red", "green"]).parse("blue"),
				InvalidEnumValueError,
			);
			deepStrictEqual(error.allowedValues, ["red", "green"]);
			expectError(
				() => s.enum(["red", "green"]).parse(1),
				InvalidEnumValueError,
			);
		});

		it("should expose the allowed values through metadata", () => {
			deepStrictEqual(
				s.enum(["small", "medium", "large"]).metadata.values,
				["small", "medium", "large"],
			);
		});

		it("should support numeric enum values", () => {
			strictEqual(s.enum([1, 2, 3]).parse(2), 2);
			expectError(
				() => s.enum([1, 2, 3]).parse(4),
				InvalidEnumValueError,
			);
		});

		it("should reject values of an unsupported primitive type", () => {
			expectError(
				() => s.enum(["a", 1]).parse(true),
				InvalidEnumValueError,
			);
		});
	});

	describe(".object()", () => {
		it("should parse an object according to its shape", () => {
			const schema = s.object({
				id: s.number(),
				name: s.string(),
			});

			deepStrictEqual(schema.parse({ id: 1, name: "Alice" }), {
				id: 1,
				name: "Alice",
			});
		});

		it("should reject null, arrays, primitives, and non-plain objects", () => {
			class Example {
				value = 1;
			}

			for (const value of [
				null,
				[],
				"object",
				1,
				true,
				new Date(),
				new Map(),
				new Example(),
			]) {
				expectError(() => s.object({}).parse(value), InvalidTypeError);
			}
		});

		it("should accept objects with a null prototype", () => {
			const input = Object.assign(Object.create(null), { id: 1 });
			deepStrictEqual(s.object({ id: s.number() }).parse(input), {
				id: 1,
			});
		});

		it("should reject missing required properties with the property's type error", () => {
			const error = expectError(
				() => s.object({ name: s.string() }).parse({}),
				InvalidTypeError,
				"Expected a string",
			);
			strictEqual(error.path, "name");
		});

		it("should include the full nested property path in errors", () => {
			const schema = s.object({
				profile: s.object({
					details: s.object({ age: s.number() }),
				}),
			});

			const error = expectError(
				() => schema.parse({ profile: { details: { age: "old" } } }),
				InvalidFormatError,
			);
			strictEqual(error.path, "profile.details.age");
			deepStrictEqual(error.pathSegments, ["profile", "details", "age"]);
		});

		it("should reject unknown keys by default", () => {
			const error = expectError(
				() =>
					s.object({ id: s.number() }).parse({ id: 1, extra: true }),
				UnknownKeyError,
				'Unknown key "extra"',
			);
			strictEqual(error.key, "extra");
			strictEqual(error.path, "extra");
		});

		it("should reject an inherited Object.prototype key supplied as an own key", () => {
			const input = Object.create(null);
			input.toString = "unexpected";
			expectError(() => s.object({}).parse(input), UnknownKeyError);
		});

		it("should expose the shape and unknown-key policy through metadata", () => {
			const shape = { id: s.number(), name: s.string() };
			const schema = s.object(shape);

			strictEqual(schema.metadata.shape, shape);
			strictEqual(schema.metadata.unknownKeys, "reject");
		});

		it("should not read inherited properties from input", () => {
			const schema = s.object({ constructor: s.string().optional() });
			strictEqual(schema.parse({}).constructor, undefined);
		});

		it("should reject unknown keys when strict() is applied", () => {
			expectError(
				() =>
					s
						.object({ id: s.number() })
						.strict()
						.parse({ id: 1, extra: true }),
				UnknownKeyError,
			);
		});

		it("should strip unknown keys when strip() is applied", () => {
			deepStrictEqual(
				s
					.object({ id: s.number() })
					.strip()
					.parse({ id: 1, extra: true }),
				{ id: 1 },
			);
		});

		it("should preserve unknown keys when passthrough() is applied", () => {
			deepStrictEqual(
				s
					.object({ id: s.number() })
					.passthrough()
					.parse({ id: 1, extra: true }),
				{ id: 1, extra: true },
			);
		});

		it("should preserve the unknown-key policy through extend()", () => {
			const schema = s
				.object({ id: s.number() })
				.passthrough()
				.extend({ name: s.string() });

			deepStrictEqual(
				schema.parse({ id: 1, name: "Alice", extra: true }),
				{ id: 1, name: "Alice", extra: true },
			);
		});

		it("should extend the shape and allow an extension to override a key", () => {
			const schema = s.object({ value: s.string() }).extend({
				value: s.number(),
				active: s.boolean(),
			});

			deepStrictEqual(schema.parse({ value: 5, active: true }), {
				value: 5,
				active: true,
			});
		});

		it("should pick only the requested properties", () => {
			const schema = s
				.object({
					id: s.number(),
					name: s.string(),
					active: s.boolean(),
				})
				.pick(["id", "name"]);

			deepStrictEqual(schema.parse({ id: 1, name: "Alice" }), {
				id: 1,
				name: "Alice",
			});
		});

		it("should omit the requested properties", () => {
			const schema = s
				.object({
					id: s.number(),
					name: s.string(),
					active: s.boolean(),
				})
				.omit(["active"]);

			deepStrictEqual(schema.parse({ id: 1, name: "Alice" }), {
				id: 1,
				name: "Alice",
			});
		});

		it("should make all properties optional with partial()", () => {
			const schema = s
				.object({ id: s.number(), name: s.string() })
				.partial();

			deepStrictEqual(schema.parse({}), {
				id: undefined,
				name: undefined,
			});
			deepStrictEqual(schema.parse({ name: "Alice" }), {
				id: undefined,
				name: "Alice",
			});
		});

		it("should include absent optional properties as own undefined properties", () => {
			const result = s
				.object({ active: s.boolean().optional() })
				.parse({});

			strictEqual(result.active, undefined);
			strictEqual(Object.hasOwn(result, "active"), true);
		});

		it("should preserve defaults on absent properties", () => {
			deepStrictEqual(
				s.object({ active: s.boolean().default(true) }).parse({}),
				{ active: true },
			);
		});

		it("should not mutate the original shape when extending", () => {
			const base = s.object({ id: s.number() });
			const extended = base.extend({ name: s.string() });

			deepStrictEqual(base.parse({ id: 1 }), { id: 1 });
			expectError(
				() => base.parse({ id: 1, name: "Alice" }),
				UnknownKeyError,
			);
			deepStrictEqual(extended.parse({ id: 1, name: "Alice" }), {
				id: 1,
				name: "Alice",
			});
		});

		it("should annotate an unknown key with its enclosing object path", () => {
			const error = expectError(
				() =>
					s
						.object({ nested: s.object({}) })
						.parse({ nested: { extra: 1 } }),
				UnknownKeyError,
			);
			strictEqual(error.path, "nested.extra");
		});

		it("should format unusual property names unambiguously in paths", () => {
			const error = expectError(
				() => s.object({ "a.b": s.number() }).parse({ "a.b": "bad" }),
				InvalidFormatError,
			);
			strictEqual(error.path, '["a.b"]');
		});

		it("should safely preserve an own __proto__ property", () => {
			const shape = Object.create(null) as Record<
				string,
				ReturnType<typeof s.string>
			>;
			Object.defineProperty(shape, "__proto__", {
				value: s.string(),
				enumerable: true,
			});

			const input = Object.create(null) as Record<string, unknown>;
			Object.defineProperty(input, "__proto__", {
				value: "data",
				enumerable: true,
			});

			const output = s.object(shape).parse(input) as Record<
				string,
				unknown
			>;
			strictEqual(Object.hasOwn(output, "__proto__"), true);
			strictEqual(output.__proto__, "data");
			strictEqual(Object.getPrototypeOf(output), Object.prototype);
		});

		it("should fail fast at the first invalid property", () => {
			const schema = s.object({
				first: s.string(),
				second: s.number(),
			});

			const error = expectError(
				() => schema.parse({ first: 123, second: "invalid" }),
				InvalidTypeError,
			);
			strictEqual(error.path, "first");
		});

		it("should preserve meta() through shape changes", () => {
			const schema = s
				.object({ id: s.number() })
				.meta({ title: "User", description: "A user" })
				.extend({ name: s.string() })
				.omit(["id"]);

			strictEqual(schema.metadata.title, "User");
			strictEqual(schema.metadata.description, "A user");
		});

		it("should preserve optional() and nullable() through shape changes", () => {
			const schema = s
				.object({ id: s.number() })
				.optional()
				.nullable()
				.extend({ name: s.string() })
				.pick(["name"]);

			strictEqual(schema.metadata.optional, true);
			strictEqual(schema.metadata.nullable, true);
			strictEqual(schema.parse(undefined), undefined);
			strictEqual(schema.parse(null), null);
			deepStrictEqual(schema.parse({ name: "Alice" }), { name: "Alice" });
		});

		it("should reject shape changes after default() or validate()", () => {
			const base = s.object({ id: s.number() });

			for (const schema of [
				base.default({ id: 1 }),
				base.validate(() => true),
			]) {
				// later modifiers must not unlock the shape again
				for (const modified of [
					schema,
					schema.meta({ title: "User" }),
					schema.optional(),
					schema.nullable(),
				]) {
					throws(
						() => modified.pick(["id"]),
						/must come before default\(\) and validate\(\)/,
					);
				}
			}
		});
	});

	describe(".array()", () => {
		it("should parse each item", () => {
			deepStrictEqual(s.array(s.number()).parse([1, 2, 3]), [1, 2, 3]);
		});

		it("should reject non-array values", () => {
			for (const value of [{}, null, "array", 1]) {
				expectError(
					() => s.array(s.string()).parse(value),
					InvalidTypeError,
				);
			}
		});

		it("should include the failing item index in the error path", () => {
			const error = expectError(
				() => s.array(s.number()).parse([1, "two", 3]),
				InvalidFormatError,
			);
			strictEqual(error.path, "[1]");
			deepStrictEqual(error.pathSegments, [1]);
		});

		it("should validate sparse array slots", () => {
			const sparse = new Array(2);
			const error = expectError(
				() => s.array(s.string()).parse(sparse),
				InvalidTypeError,
			);
			strictEqual(error.path, "[0]");
		});

		it("should enforce a minimum length", () => {
			const schema = s.array(s.string()).min(2);

			strictEqual(schema.metadata.minLength, 2);
			deepStrictEqual(schema.parse(["a", "b"]), ["a", "b"]);
			const error = expectError(
				() => schema.parse(["a"]),
				ArrayMinLengthError,
			);
			strictEqual(error.minimum, 2);
		});

		it("should enforce a maximum length", () => {
			const schema = s.array(s.string()).max(2);

			strictEqual(schema.metadata.maxLength, 2);
			deepStrictEqual(schema.parse(["a", "b"]), ["a", "b"]);
			const error = expectError(
				() => schema.parse(["a", "b", "c"]),
				ArrayMaxLengthError,
			);
			strictEqual(error.maximum, 2);
		});

		it("should enforce an exact length", () => {
			const schema = s.array(s.number()).length(2);

			strictEqual(schema.metadata.minLength, 2);
			strictEqual(schema.metadata.maxLength, 2);
			deepStrictEqual(schema.parse([1, 2]), [1, 2]);
			expectError(() => schema.parse([1]), ArrayMinLengthError);
			expectError(() => schema.parse([1, 2, 3]), ArrayMaxLengthError);
		});

		it("should retain the strictest bounds when constraints are chained", () => {
			const schema = s.array(s.number()).min(2).max(4).min(3).max(3);

			strictEqual(schema.metadata.minLength, 3);
			strictEqual(schema.metadata.maxLength, 3);
			deepStrictEqual(schema.parse([1, 2, 3]), [1, 2, 3]);
			expectError(() => schema.parse([1, 2]), ArrayMinLengthError);
			expectError(() => schema.parse([1, 2, 3, 4]), ArrayMaxLengthError);
		});

		it("should expose the item schema through metadata", () => {
			const item = s.string();
			strictEqual(s.array(item).metadata.item, item);
		});

		it("should preserve the original schema when adding constraints", () => {
			const original = s.array(s.number());
			const constrained = original.min(2);

			notStrictEqual(original, constrained);
			strictEqual(original.metadata.minLength, undefined);
			deepStrictEqual(original.parse([1]), [1]);
			expectError(() => constrained.parse([1]), ArrayMinLengthError);
		});

		it("should construct paths through nested objects and arrays", () => {
			const schema = s.object({
				users: s.array(
					s.object({
						profile: s.object({ age: s.number() }),
					}),
				),
			});

			const error = expectError(
				() =>
					schema.parse({
						users: [
							{ profile: { age: 20 } },
							{ profile: { age: "old" } },
						],
					}),
				InvalidFormatError,
			);
			strictEqual(error.path, "users[1].profile.age");
			deepStrictEqual(error.pathSegments, ["users", 1, "profile", "age"]);
		});

		it("should fail fast on the first invalid array item", () => {
			const error = expectError(
				() => s.array(s.number()).parse(["bad", "also bad"]),
				InvalidFormatError,
			);
			strictEqual(error.path, "[0]");
		});
	});

	describe(".record()", () => {
		it("should parse every value in a record", () => {
			deepStrictEqual(
				s.record(s.number()).parse({ first: 1, second: 2 }),
				{ first: 1, second: 2 },
			);
		});

		it("should accept an empty record", () => {
			deepStrictEqual(s.record(s.string()).parse({}), {});
		});

		it("should accept records with a null prototype", () => {
			const input = Object.assign(Object.create(null), { first: 1 });
			deepStrictEqual(s.record(s.number()).parse(input), { first: 1 });
		});

		it("should reject arrays, null, primitives, and non-plain objects", () => {
			for (const value of [
				[],
				null,
				"record",
				1,
				new Date(),
				new Map(),
			]) {
				expectError(
					() => s.record(s.string()).parse(value),
					InvalidTypeError,
				);
			}
		});

		it("should include the failing record key in the error path", () => {
			const error = expectError(
				() => s.record(s.number()).parse({ good: 1, bad: "no" }),
				InvalidFormatError,
			);
			strictEqual(error.path, "bad");
		});

		it("should quote unusual record keys in error paths", () => {
			const error = expectError(
				() => s.record(s.number()).parse({ "bad.key": "no" }),
				InvalidFormatError,
			);
			strictEqual(error.path, '["bad.key"]');
		});

		it("should expose the value schema through metadata", () => {
			const valueSchema = s.boolean();
			strictEqual(
				s.record(valueSchema).metadata.valueSchema,
				valueSchema,
			);
		});

		it("should safely preserve an own __proto__ key", () => {
			const input = Object.create(null) as Record<string, unknown>;
			Object.defineProperty(input, "__proto__", {
				value: "record data",
				enumerable: true,
			});

			const output = s.record(s.string()).parse(input);
			strictEqual(Object.hasOwn(output, "__proto__"), true);
			strictEqual(output.__proto__, "record data");
			strictEqual(Object.getPrototypeOf(output), Object.prototype);
		});
	});

	describe(".tuple()", () => {
		it("should parse values using the schema at each position", () => {
			deepStrictEqual(
				s
					.tuple([s.string(), s.number(), s.boolean()])
					.parse(["hello", 42, true]),
				["hello", 42, true],
			);
		});

		it("should reject non-array values with InvalidTypeError", () => {
			expectError(
				() => s.tuple([s.string()]).parse({}),
				InvalidTypeError,
			);
		});

		it("should require exactly the declared number of elements", () => {
			const schema = s.tuple([s.string(), s.number()]);

			deepStrictEqual(schema.parse(["x", 1]), ["x", 1]);
			const short = expectError(
				() => schema.parse(["x"]),
				TupleLengthError,
			);
			strictEqual(short.expected, 2);
			strictEqual(short.received, 1);
			const long = expectError(
				() => schema.parse(["x", 1, true]),
				TupleLengthError,
			);
			strictEqual(long.received, 3);
		});

		it("should attach the failing tuple index to an element error", () => {
			const error = expectError(
				() =>
					s
						.tuple([s.string(), s.number()])
						.parse(["x", "not a number"]),
				InvalidFormatError,
			);
			strictEqual(error.path, "[1]");
		});

		it("should support optional tuple elements", () => {
			deepStrictEqual(
				s
					.tuple([s.string(), s.number().optional()])
					.parse(["x", undefined]),
				["x", undefined],
			);
		});

		it("should support an empty tuple", () => {
			deepStrictEqual(s.tuple([]).parse([]), []);
			expectError(() => s.tuple([]).parse([1]), TupleLengthError);
		});

		it("should expose the item schemas through metadata", () => {
			const items = [s.string(), s.number()];
			strictEqual(s.tuple(items).metadata.items, items);
		});
	});

	describe(".union()", () => {
		it("should parse a value using the first matching branch", () => {
			strictEqual(
				s.union([s.string(), s.number()]).parse("hello"),
				"hello",
			);
			strictEqual(s.union([s.string(), s.number()]).parse(42), 42);
		});

		it("should return the parsed result from the matching branch", () => {
			const schema = s.union([s.string().trim(), s.number()]);
			strictEqual(schema.parse(" hello "), "hello");
		});

		it("should expose the final branch error as cause", () => {
			const error = expectError(
				() => s.union([s.string(), s.number()]).parse(false),
				UnionError,
				"Input did not match any union branch",
			);
			ok(error.cause instanceof InvalidTypeError);
		});

		it("should expose its branches through metadata", () => {
			const branches = [s.string(), s.number()];
			strictEqual(s.union(branches).metadata.schemas, branches);
		});

		it("should not swallow unexpected errors from a branch", () => {
			const cause = new Error("oh no");
			const broken = s.lazy<string>(() => {
				throw cause;
			});
			const schema = s.union([broken, s.number()]);

			let caught: unknown;
			try {
				schema.parse("hello");
			} catch (error) {
				caught = error;
			}
			strictEqual(caught, cause);
		});

		it("should add the enclosing property path to UnionError", () => {
			const error = expectError(
				() =>
					s
						.object({ value: s.union([s.string(), s.number()]) })
						.parse({ value: false }),
				UnionError,
			);
			strictEqual(error.path, "value");
		});
	});

	describe(".unknown()", () => {
		it("should accept any input unchanged", () => {
			const object = { nested: [1, "two"] };
			const symbol = Symbol("x");
			strictEqual(s.unknown().parse(object), object);
			strictEqual(s.unknown().parse(undefined), undefined);
			strictEqual(s.unknown().parse(null), null);
			strictEqual(s.unknown().parse(symbol), symbol);
		});
	});

	describe(".null()", () => {
		it("should accept null", () => {
			strictEqual(s.null().parse(null), null);
		});

		it("should reject undefined and all non-null values with InvalidTypeError", () => {
			for (const value of [undefined, 0, false, "null", {}, []]) {
				expectError(() => s.null().parse(value), InvalidTypeError);
			}
		});
	});

	describe(".lazy()", () => {
		it("should defer schema construction until the first parse", () => {
			let calls = 0;
			const schema = s.lazy(() => {
				calls++;
				return s.string();
			});

			strictEqual(calls, 0);
			strictEqual(schema.parse("hello"), "hello");
			strictEqual(calls, 1);
		});

		it("should cache the resolved schema", () => {
			let calls = 0;
			const schema = s.lazy(() => {
				calls++;
				return s.number();
			});

			strictEqual(schema.parse(1), 1);
			strictEqual(schema.parse(2), 2);
			strictEqual(calls, 1);
		});

		it("should propagate getter errors and retry schema construction", () => {
			let calls = 0;
			const cause = new Error("not ready");
			const schema = s.lazy(() => {
				calls++;
				if (calls === 1) throw cause;
				return s.string();
			});

			let caught: unknown;
			try {
				schema.parse("hello");
			} catch (error) {
				caught = error;
			}
			strictEqual(caught, cause);
			strictEqual(schema.parse("hello"), "hello");
			strictEqual(calls, 2);
		});

		it("should validate recursively defined schemas", () => {
			type NodeValue = {
				value: string;
				children: NodeValue[];
			};

			let node: Schema<NodeValue>;
			node = s.lazy<NodeValue>(
				() =>
					s.object({
						value: s.string(),
						children: s.array(node),
					}) as Schema<NodeValue>,
			);

			const input = {
				value: "root",
				children: [{ value: "child", children: [] }],
			};
			deepStrictEqual(node.parse(input), input);
		});

		it("should preserve nested paths in recursively defined schemas", () => {
			type NodeValue = { value: string; children: NodeValue[] };
			let node: Schema<NodeValue>;
			node = s.lazy<NodeValue>(
				() =>
					s.object({
						value: s.string(),
						children: s.array(node),
					}) as Schema<NodeValue>,
			);

			const error = expectError(
				() =>
					node.parse({
						value: "root",
						children: [{ value: 1, children: [] }],
					}),
				InvalidTypeError,
			);
			strictEqual(error.path, "children[0].value");
		});
	});

	describe(".json()", () => {
		it("should accept JSON primitives", () => {
			strictEqual(s.json().parse("hello"), "hello");
			strictEqual(s.json().parse(42), 42);
			strictEqual(s.json().parse(true), true);
			strictEqual(s.json().parse(false), false);
			strictEqual(s.json().parse(null), null);
		});

		it("should accept nested JSON arrays and objects", () => {
			const value = {
				name: "Alice",
				active: true,
				scores: [1, 2, 3],
				profile: {
					city: "London",
					verified: false,
				},
			};

			deepStrictEqual(s.json().parse(value), value);
		});

		it("should accept empty arrays and objects", () => {
			deepStrictEqual(s.json().parse([]), []);
			deepStrictEqual(s.json().parse({}), {});
		});

		it("should treat a JSON-looking string as a string rather than parsing it", () => {
			const input = '{"name":"Alice"}';
			strictEqual(s.json().parse(input), input);
		});

		it("should reject values that are not representable in JSON", () => {
			for (const value of [
				undefined,
				() => undefined,
				Symbol("x"),
				1n,
				new Date(),
				new Error(),
				new Map(),
			]) {
				expectError(() => s.json().parse(value), UnionError);
			}
		});

		it("should reject non-finite numbers through the union", () => {
			expectError(() => s.json().parse(NaN), UnionError);
			expectError(() => s.json().parse(Infinity), UnionError);
		});

		it("should reject sparse arrays containing missing values", () => {
			const sparse = new Array(1);
			expectError(() => s.json().parse(sparse), UnionError);
		});

		it("should preserve the failing record key in a nested JSON union cause", () => {
			const error = expectError(
				() => s.json().parse({ nested: [1, undefined] }),
				UnionError,
			);
			ok(error.cause instanceof SchemaValidationError);
			strictEqual((error.cause as SchemaValidationError).path, "nested");
		});
	});
});
