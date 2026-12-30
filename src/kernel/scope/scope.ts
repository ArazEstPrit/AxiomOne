import { AsyncLocalStorage } from "async_hooks";
import type {
	ScopeContext,
	ScopeHandle,
	ScopeKind,
	Scope,
	ScopeAttributes,
	ScopeCallback,
} from "./types.ts";
import { randomUUID } from "crypto";
import { ParentScopeEndError } from "./errors.ts";
import { log } from "#kernel/log";
import { assertTestGlobal } from "#utils/test";

declare module "#kernel/log" {
	export interface LogMap {
		"scope:start": { scope: Scope };
		"scope:end": { scopeId: string };
		"scope:attribute-change": {
			scopeId: string;
			field: string;
			value: unknown;
		};
	}
}

const SCOPE_LOG_SEVERITY = 50;

const storage = new AsyncLocalStorage<ScopeContext>();

export function currentScope(): Readonly<Scope> | null {
	return Object.freeze(storage.getStore()?.stack.at(-1)) || null;
}

export function scopeStack(): readonly Readonly<Scope>[] {
	return Object.freeze(
		storage.getStore()?.stack.map(n => Object.freeze(n)) || [],
	);
}

export function scopeStackOf<K extends ScopeKind>(
	kind: K,
): readonly Readonly<Scope<K>>[] {
	return scopeStack().filter(n => n.kind == kind) as Scope<K>[];
}

export function currentScopeOf<K extends ScopeKind>(
	kind: K,
): Readonly<Scope<K>> | null {
	return (
		Object.freeze(
			scopeStack()
				.filter(n => n.kind == kind)
				.at(-1) as Scope<K>,
		) || null
	);
}

/**
 * Please be very careful when using this.
 *
 * `AsyncLocalStorage.enterWith()` doesn't work the way we want when dealing
 * with async functions.
 *
 * This leads to behavior we don't want from `begin()`:
 *
 * ```ts
 * async function foo() {
 *     using _ = begin("foo");
 *     // Current scope: "foo"
 *     return await someAsyncFn();
 *     // intuitively, the "foo" scope SHOULD end here
 * }
 *
 * async function bar() {
 *     using _ = begin("bar");
 *     // Current scope: "bar"
 *     const result = await foo()
 *     // Current scope: still "foo" !!!
 * }
 * ```
 *
 * Here, the `"foo"` scope leaks into the parent! This will cause a
 * ParentScopeEndError in `bar()`, as the `"foo"` child scope is still technically
 * active when ending `"bar"`.
 *
 * So `begin()` should only be used in synchronous functions. More
 * specifically, there should be no `await`s between `begin()` and `.end()`.
 *
 * I don't want to remove this because its syntax is a lot prettier, but I
 * recommend using only using `run()` throughout the app.
 */
export function begin<K extends ScopeKind>(
	kind: K,
	name: string,
	attributes?: ScopeAttributes<K>,
): ScopeHandle<K>;
export function begin(
	name: string,
	attributes?: ScopeAttributes<"scope">,
): ScopeHandle<"scope">;
export function begin(
	kindOrName: ScopeKind | string,
	nameOrAttributes?: string | ScopeAttributes,
	attr?: ScopeAttributes,
): ScopeHandle {
	const [kind, name, attributes] = (
		typeof nameOrAttributes == "string"
			? [kindOrName, nameOrAttributes, attr]
			: ["scope", kindOrName, nameOrAttributes]
	) as [ScopeKind, string, ScopeAttributes];

	const handle = createScope(kind, name, attributes);

	storage.enterWith({ stack: [...scopeStack(), handle.scope] });

	return handle;
}

export function run<T, K extends ScopeKind>(
	kind: K,
	name: string,
	fn: ScopeCallback<T, K>,
	attributes?: ScopeAttributes<K>,
): T;
export function run<T, K extends "scope">(
	name: string,
	fn: ScopeCallback<T, K>,
	attributes?: ScopeAttributes<K>,
): T;
export function run<T>(
	kindOrName: ScopeKind | string,
	nameOrFn: string | ScopeCallback<T>,
	fnOrAttributes?: ScopeCallback<T> | ScopeAttributes,
	attr?: ScopeAttributes,
): T {
	const [kind, name, fn, attributes] = (
		typeof nameOrFn == "function"
			? ["scope", kindOrName, nameOrFn, fnOrAttributes]
			: [kindOrName, nameOrFn, fnOrAttributes, attr]
	) as [ScopeKind, string, ScopeCallback<T>, ScopeAttributes];

	const handle = createScope(kind, name, attributes);

	return storage.run({ stack: [...scopeStack(), handle.scope] }, () => {
		let result: T;
		let isAsync: boolean;

		try {
			result = fn(handle);
			isAsync = result instanceof Promise;
		} catch (error) {
			handle.end();
			throw error;
		}

		if (isAsync)
			return Promise.resolve(result).finally(() => handle.end()) as T;

		handle.end();
		return result;
	}) as T;
}

export function setKindAttribute<
	K extends ScopeKind,
	F extends keyof ScopeAttributes<K>,
	A extends ScopeAttributes<K>[F],
>(kind: K, field: F, value: A): A {
	const scope = currentScopeOf(kind);
	if (!scope) return value;

	scope.attributes[field] = value;
	log("scope:attribute-change", SCOPE_LOG_SEVERITY, `Scope attribute set`, {
		scopeId: scope.id,
		field: field as string,
		value,
	});

	return value;
}

function createScope<K extends ScopeKind>(
	kind: K,
	name: string,
	attributes: ScopeAttributes,
): ScopeHandle<K> {
	return createHandle({
		id: randomUUID(),
		kind,
		name,
		parentId: currentScope()?.id || null,
		attributes,
	} as Scope<K>);
}

function createHandle<K extends ScopeKind>(scope: Scope<K>): ScopeHandle<K> {
	let ended = false;

	const end = () => {
		if (ended) return;
		if (currentScope()?.id !== scope.id) throw new ParentScopeEndError();

		ended = true;

		storage.enterWith({
			stack: scopeStack().slice(0, -1),
		});

		log("scope:end", SCOPE_LOG_SEVERITY, "Scope ended", {
			scopeId: scope.id,
		});
	};

	log("scope:start", SCOPE_LOG_SEVERITY, "Scope started", { scope });

	return {
		get id() {
			return scope.id;
		},
		get scope() {
			return Object.freeze(scope);
		},
		get ended() {
			return ended;
		},

		setAttribute(field, value) {
			scope.attributes[field] = value;

			log(
				"scope:attribute-change",
				SCOPE_LOG_SEVERITY,
				`Scope attribute set`,
				{
					scopeId: scope.id,
					field: field as string,
					value,
				},
			);

			return value;
		},
		end,
		[Symbol.dispose]: end,
	};
}

export function __resetState() {
	assertTestGlobal();

	storage.disable();
}
