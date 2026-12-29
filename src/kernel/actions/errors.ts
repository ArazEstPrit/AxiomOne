import { SchemaValidationError } from "#utils/schema";

export class ActionError extends Error {
	action: string;
	constructor(action: string, message: string, cause?: unknown) {
		super(message, { cause });
		this.action = action;
		this.name = new.target.name;
	}
}

export class ActionNotFoundError extends ActionError {
	constructor(actionName: string) {
		super(actionName, `Action "${actionName}" not found`);
	}
}

export class ActionExecutionError extends ActionError {
	constructor(actionName: string, cause?: unknown) {
		super(
			actionName,
			`Action "${actionName}" threw during execution`,
			cause,
		);
	}
}

export class ArgumentError extends ActionError {
	override cause?: SchemaValidationError;
	constructor(actionName: string, cause: SchemaValidationError) {
		super(actionName, cause.message);
		this.cause = cause;
	}
}
