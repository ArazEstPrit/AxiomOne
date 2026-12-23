import type { EnumValue, ValidationPathSegment } from "./types.ts";

export class SchemaValidationError extends Error {
	private readonly segments: ValidationPathSegment[] = [];

	constructor(message: string, cause?: unknown) {
		super(message, cause === undefined ? undefined : { cause });
		this.name = new.target.name;
	}

	get path(): string {
		return this.segments.reduce((path, segment) => {
			if (typeof segment === "number") return `${path}[${segment}]`;

			const identifier = /^[a-zA-Z_$][\w$]*$/.test(segment);

			if (!identifier) return `${path}[${JSON.stringify(segment)}]`;

			return path ? `${path}.${segment}` : segment;
		}, "") as string;
	}

	get pathSegments(): readonly ValidationPathSegment[] {
		return [...this.segments];
	}

	setParent(parentName: string): this {
		this.segments.unshift(parentName);
		return this;
	}

	setIndex(index: number): this {
		this.segments.unshift(index);
		return this;
	}
}

export class InvalidTypeError extends SchemaValidationError {
	readonly expected: string;
	readonly received: string;

	constructor(
		expected: string,
		received: string,
		message = `Expected ${expected}`,
	) {
		super(message);
		this.expected = expected;
		this.received = received;
	}
}

export class InvalidValueError extends SchemaValidationError {}

export class InvalidNumberError extends InvalidValueError {
	readonly value: number;
	constructor(value: number) {
		super("Expected a finite number");
		this.value = value;
	}
}

export class NotIntegerError extends InvalidValueError {
	readonly value: number;
	constructor(value: number) {
		super("Expected an integer");
		this.value = value;
	}
}

export class InvalidLiteralError extends InvalidValueError {
	readonly expected: unknown;
	readonly received: unknown;
	constructor(expected: unknown, received: unknown) {
		super(`Expected ${JSON.stringify(expected)}`);
		this.expected = expected;
		this.received = received;
	}
}

export class InvalidEnumValueError extends InvalidValueError {
	readonly allowedValues: readonly EnumValue[];
	readonly received: unknown;

	constructor(allowedValues: readonly EnumValue[], received: unknown) {
		super(`Expected one of: ${allowedValues.join(", ")}`);
		this.allowedValues = allowedValues;
		this.received = received;
	}
}

export class InvalidFormatError extends SchemaValidationError {
	readonly format: string;

	constructor(format: string, message: string) {
		super(message);
		this.format = format;
	}
}

export class UnknownKeyError extends SchemaValidationError {
	readonly key: string;
	constructor(key: string) {
		super(`Unknown key "${key}"`);
		this.setParent(key);
		this.key = key;
	}
}

export class StringMinLengthError extends SchemaValidationError {
	readonly minimum: number;
	constructor(minimum: number) {
		super(`String must contain at least ${minimum} characters`);
		this.minimum = minimum;
	}
}

export class StringMaxLengthError extends SchemaValidationError {
	readonly maximum: number;
	constructor(maximum: number) {
		super(`String must contain at most ${maximum} characters`);
		this.maximum = maximum;
	}
}

export class NumberMinError extends SchemaValidationError {
	readonly minimum: number;
	readonly exclusive: boolean;
	constructor(minimum: number, exclusive: boolean) {
		super(
			exclusive
				? `Number must be greater than ${minimum}`
				: `Number must be at least ${minimum}`,
		);
		this.minimum = minimum;
		this.exclusive = exclusive;
	}
}

export class NumberMaxError extends SchemaValidationError {
	readonly maximum: number;
	readonly exclusive: boolean;
	constructor(maximum: number, exclusive: boolean) {
		super(
			exclusive
				? `Number must be less than ${maximum}`
				: `Number must be at most ${maximum}`,
		);
		this.maximum = maximum;
		this.exclusive = exclusive;
	}
}

export class ArrayMinLengthError extends SchemaValidationError {
	readonly minimum: number;
	constructor(minimum: number) {
		super(`Array must contain at least ${minimum} items`);
		this.minimum = minimum;
	}
}

export class ArrayMaxLengthError extends SchemaValidationError {
	readonly maximum: number;
	constructor(maximum: number) {
		super(`Array must contain at most ${maximum} items`);
		this.maximum = maximum;
	}
}

export class TupleLengthError extends SchemaValidationError {
	readonly expected: number;
	readonly received: number;
	constructor(expected: number, received: number) {
		super(`Expected exactly ${expected} items`);
		this.expected = expected;
		this.received = received;
	}
}

export class CustomValidationError extends SchemaValidationError {}

export class DefaultValueError extends SchemaValidationError {
	constructor(cause: unknown) {
		super(
			cause instanceof Error
				? `Default value factory failed: ${cause.message}`
				: "Default value factory failed",
			cause,
		);
	}
}

export class UnionError extends SchemaValidationError {
	constructor(cause?: unknown) {
		super("Input did not match any union branch", cause);
	}
}
