import type { SchemaOf } from "#utils/schema";
import { ActionError } from "./errors.ts";

/**
 * Maps Action names to arguments and return types. All Actions must exist within the
 * `ActionMap`. Modules can extend this interface like so:
 * ```
 * // src/modules/my-module/index.ts
 * declare module "#kernel/actions" {
 * 	interface ActionMap {
 *		"my-module:my-action": ActionDefinition<void, void>;
 *		"my-module:my-other-action": ActionDefinition<
 *			{
 *				a: number;
 *				b: string;
 *			},
 *			ItemActionResult<{ c: boolean; d: PlainDate }>
 *		>;
 * 	}
 * }
 * ```
 *
 * Action names should have the following format: `"module-name:action-name"`.
 * Nested namespaces are also supported: `"module-name:ns1:ns2:action-name"`
 *
 * If defining an action with no arguments, provide void as the argument type.
 * If defining an action with no result, provide void as the result
 * type.
 */
export interface ActionMap {}

export type ActionDefinition<A, R> = { arguments: A; returns: R };

export type ActionName = keyof ActionMap;

type SuccessfulActionResult<T> = {
	success: true;
	data: T;
};

type UnsuccessfulActionResult = {
	success: false;
	error: ActionError;
};

type ActionResult<T> = SuccessfulActionResult<T> | UnsuccessfulActionResult;

export type ArgumentsOf<N extends ActionName = ActionName> =
	ActionMap[N]["arguments"];

export type ResultOf<N extends ActionName = ActionName> =
	ActionMap[N]["returns"];

export type ActionResultOf<N extends ActionName = ActionName> =
	ResultOf<N> extends Promise<infer T>
		? Promise<ActionResult<T>> | UnsuccessfulActionResult
		: ActionResult<ResultOf<N>>;

export type ActionNameWithNoArgs = {
	[K in ActionName]: void extends ArgumentsOf<K> ? K : never;
}[ActionName];

export interface Action<
	N extends ActionName = ActionName,
	A extends ArgumentsOf<N> = ArgumentsOf<N>,
	U extends ResultOf<N> = ResultOf<N>,
> {
	name: N;
	displayName?: string;
	description?: string;
	arguments: SchemaOf<A>;
	/**
	 * Action results aren't validated. This is here moreso to specify the
	 * structure of the output for consumers.
	 * Since arguments are validated, and define a sort of pre-condition for the
	 * input data, it would be nice to also specify post-conditions for the
	 * output, but it's not really needed yet. I trust that, given valid input,
	 * an action will return valid output.
	 */
	result: SchemaOf<Awaited<U>>;
	execute(params: A): U;
}

export type ActionInfo<N extends ActionName = ActionName> = Readonly<
	Omit<Action<N>, "execute">
>;
