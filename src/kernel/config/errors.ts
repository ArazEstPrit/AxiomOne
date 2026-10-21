export class ConfigError extends Error {
	override name = "ConfigError";
}

export class ConfigFileError extends Error {
	path: string;
	constructor(path: string, cause?: unknown) {
		super(`Error reading config file at "${path}"`, { cause });
		this.path = path;
		this.name = "ConfigFileError";
	}
}

export class ConfigFieldError extends ConfigError {
	field: string;
	constructor(message: string, field: string, cause?: unknown) {
		super(message, { cause });
		this.field = field;
		this.name = "ConfigFieldError";
	}
}

export class ConfigFieldTypeError extends ConfigFieldError {
	constructor(field: string) {
		super(`Config field "${field}" has wrong type`, field);
		this.name = "ConfigFieldTypeError";
	}
}

export class InvalidConfigFieldError extends ConfigFieldError {
	constructor(field: string, cause: unknown) {
		super(
			`Config field "${field}" is invalid: ${cause || "(no validation error provided)"}`,
			field,
			cause,
		);
		this.name = "InvalidConfigFieldError";
	}
}

export class ConfigFieldNotAnOptionError extends ConfigFieldError {
	options: unknown[];
	constructor(field: string, value: unknown, options: unknown[]) {
		super(
			`"${String(value)}" is not an option for config field "${field}". Try: ${options.join(", ")}`,
			field,
		);
		this.options = options;
		this.name = "ConfigFieldNotAnOptionError";
	}
}

export class ConfigFieldMultipleOptionsError extends ConfigFieldError {
	constructor(field: string) {
		super(`Config field "${field}" can only accept one option.`, field);
		this.name = "ConfigFieldMultipleOptionsError";
	}
}
