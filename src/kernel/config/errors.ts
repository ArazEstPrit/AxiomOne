export class ConfigError extends Error {}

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
