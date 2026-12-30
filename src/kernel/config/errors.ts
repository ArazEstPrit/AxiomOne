export class ConfigError extends Error {
	constructor(message: string, cause?: unknown) {
		super(message, { cause });
		this.name = new.target.name;
	}
}

export class ConfigFileError extends ConfigError {
	path: string;
	constructor(path: string, cause?: unknown) {
		super(`Error reading config file at "${path}"`, { cause });
		this.path = path;
	}
}

export class ConfigFieldError extends ConfigError {
	field: string;
	constructor(message: string, field: string, cause?: unknown) {
		super(message, { cause });
		this.field = field;
	}
}
