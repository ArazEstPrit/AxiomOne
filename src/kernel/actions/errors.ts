import { SchemaValidationError } from "#utils/schema";

export class ActionError extends Error {
	action: string;
	constructor(action: string, message: string, cause?: unknown) {
		super(message, { cause });
		this.name = "ActionError";
		this.action = action;
	}
}

export class ActionNotFoundError extends ActionError {
	constructor(actionName: string) {
		super(actionName, `Action "${actionName}" not found`);
		this.name = "ActionNotFoundError";
	}
}

export class ActionExecutionError extends ActionError {
	constructor(actionName: string, cause?: unknown) {
		super(
			actionName,
			`Action "${actionName}" threw during execution`,
			cause,
		);
		this.name = "ActionExecutionError";
	}
}

export class ArgumentError extends ActionError {
	override cause?: SchemaValidationError;
	constructor(actionName: string, cause: SchemaValidationError) {
		super(actionName, cause.message);
		this.name = "ArgumentError";
		this.cause = cause;
	}
}
