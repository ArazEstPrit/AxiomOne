import { run } from "#kernel/scope";
import { deepFreeze } from "#utils";
import { type Schema, SchemaValidationError } from "#utils/schema";
import { assertTestGlobal } from "#utils/test";
import {
	ActionError,
	ActionExecutionError,
	ActionNotFoundError,
	ArgumentError,
} from "./errors.ts";
import type {
	Action,
	ActionInfo,
	ActionName,
	ActionNameWithNoArgs,
	ActionResultOf,
	ArgumentsOf,
} from "./types.ts";

declare module "#kernel/scope" {
	export interface ScopeKindMap {
		action: { name: ActionName; args: ArgumentsOf; result: ActionResultOf };
	}
}

const actionMap = new Map<ActionName, Action>();

export function register<N extends ActionName>(action: Action<N>) {
	deepFreeze(action); // TODO problem with schema regex
	actionMap.set(action.name, action);
}

export function call<const N extends ActionName>(
	actionName: N,
	rawArgs: ArgumentsOf<N>,
): ActionResultOf<N>;
export function call<const N extends ActionNameWithNoArgs>(
	actionName: N,
	rawArgs?: ArgumentsOf<N>,
): ActionResultOf<N>;
export function call<const N extends ActionName>(
	actionName: N,
	input?: ArgumentsOf<N>,
): ActionResultOf<N> {
	return run(
		"action",
		`Action "${actionName}"`,
		h => {
			try {
				const action = getAction(actionName);

				const args = parseArgs(action.arguments, input, actionName);

				return h.setAttribute(
					"result",
					executeAction(action, args) as ActionResultOf,
				) as ActionResultOf<N>;
			} catch (error) {
				return h.setAttribute("result", {
					success: false,
					error: error as ActionError,
				}) as ActionResultOf<N>;
			}
		},
		{
			name: actionName,
			args: input!,
			result: null!,
		},
	);
}

function getAction<N extends ActionName>(actionName: N): Action<N> {
	if (!actionMap.has(actionName)) throw new ActionNotFoundError(actionName);
	return actionMap.get(actionName) as Action<N>;
}

function executeAction<N extends ActionName>(
	action: Action<N>,
	args: ArgumentsOf<N>,
): ActionResultOf<N> {
	const catchError = (err: unknown) =>
		({
			success: false,
			error: new ActionExecutionError(action.name, err),
		}) as ActionResultOf<N>;

	const formatResult = (data: unknown) =>
		({
			success: true,
			data: data,
		}) as ActionResultOf<N>;

	try {
		const output = action.execute(args);

		if (output instanceof Promise)
			return output
				.then(formatResult)
				.catch(catchError) as ActionResultOf<N>;

		return formatResult(output);
	} catch (err) {
		return catchError(err) as ActionResultOf<N>;
	}
}

function parseArgs<N extends ActionName>(
	argDef: Action<N>["arguments"],
	args: unknown,
	actionName: N,
): ArgumentsOf<N> {
	try {
		return (argDef as Schema<ArgumentsOf<N>>).parse(args);
	} catch (error) {
		throw new ArgumentError(actionName, error as SchemaValidationError);
	}
}

export function getActionInfo<N extends ActionName>(
	name: N,
): ActionInfo<N> | null {
	const action = actionMap.get(name) as Action<N> | undefined;
	if (!action) return null;

	const info = {
		name: action.name,
		arguments: action.arguments,
		result: action.result,
	} as Record<string, unknown>;
	if (action.displayName) info.displayName = action.displayName;
	if (action.description) info.description = action.description;

	return deepFreeze(info) as ActionInfo<N>;
}

export function getActionNames(): ActionName[] {
	return actionMap.keys().toArray();
}

export function getAllActionInfo(): ActionInfo[] {
	return getActionNames().map(a => getActionInfo(a)!);
}

export function __resetState(): void {
	assertTestGlobal();

	actionMap.clear();
}
