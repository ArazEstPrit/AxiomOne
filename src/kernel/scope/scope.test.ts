import { initTestGlobal } from "#utils/test";
import { before, beforeEach, describe, it } from "node:test";
import {
	__resetState,
	begin,
	currentScope,
	currentScopeOf,
	scopeStackOf,
	run,
	setKindAttribute,
	scopeStack,
} from "./scope.ts";
import {
	deepStrictEqual,
	notStrictEqual,
	ok,
	rejects,
	strictEqual,
	throws,
} from "assert";
import type { Scope, ScopeHandle } from "./types.ts";

declare module "#kernel/scope" {
	export interface ScopeKindMap {
		"test:ignore": Record<string, unknown>;
	}
}

describe("Kernel.Scope", () => {
	before(() => {
		initTestGlobal();
	});

	beforeEach(() => {
		__resetState();
	});

	describe(".current()", () => {
		it("should return null when there is no active scope", () => {
			ok(!currentScope());
		});

		it("should return the current scope", () => {
			using handle = begin("test", {});

			strictEqual(currentScope(), handle.scope);
		});

		it("should return the innermost scope", () => {
			{
				using _ = begin("outer", {});
				using inner = begin("inner", {});

				strictEqual(currentScope(), inner.scope);
			}
		});

		it("should return null after the root scope ends", () => {
			using handle = begin("test", {});

			handle.end();

			ok(!currentScope());
		});
	});

	describe(".scopeStack()", () => {
		it("should return an empty stack when there is no active scope", () => {
			ok(scopeStack().length == 0);
		});

		it("should contain the current scope", () => {
			using handle = begin("test", {});

			deepStrictEqual(scopeStack(), [handle.scope]);
		});

		it("should contain nested scopes from root to current", () => {
			using outer = begin("outer", {});
			using inner = begin("inner", {});

			deepStrictEqual(scopeStack(), [outer.scope, inner.scope]);
		});

		it("should restore the parent when a child ends", () => {
			using outer = begin("outer", {});
			using inner = begin("inner", {});

			inner.end();

			deepStrictEqual(scopeStack(), [outer.scope]);
			strictEqual(currentScope(), outer.scope);
		});

		it("should return a readonly snapshot", () => {
			using outer = begin("outer", {});
			using inner = begin("inner", {});

			const before = scopeStack();

			inner.end();

			deepStrictEqual(before, [outer.scope, inner.scope]);
		});
	});

	describe(".scopeStackOf()", () => {
		it("should return an empty stack when there are no scopes", () => {
			ok(scopeStackOf("scope").length == 0);
		});

		it("should return scopes matching the requested kind", () => {
			using first = begin("scope", "first", {});
			using _ = begin("test:ignore", "ignore", {});
			using second = begin("scope", "second", {});
			using _2 = begin("test:ignore", "ignore", {});
			using _3 = begin("test:ignore", "ignore", {});

			deepStrictEqual(scopeStackOf("scope"), [first.scope, second.scope]);
		});
	});

	describe(".currentScopeOf()", () => {
		it("should return null when there is no matching scope", () => {
			ok(!currentScopeOf("scope"));
		});

		it("should return the current scope of the requested kind", () => {
			using _ = begin("outer", {});
			using inner = begin("inner", {});

			strictEqual(currentScopeOf("scope"), inner.scope);
		});

		it("should return the nearest matching scope", () => {
			using _ = begin("scope", "first", {});
			using _2 = begin("test:ignore", "ignore", {});
			using second = begin("scope", "second", {});
			using _3 = begin("test:ignore", "ignore", {});
			using _4 = begin("test:ignore", "ignore", {});

			strictEqual(currentScopeOf("scope"), second.scope);
		});
	});

	describe(".begin()", () => {
		it("should create a scope", () => {
			using handle = begin("test", {});

			ok(!!handle.scope && !!handle.id);
		});

		it("should assign a unique id", () => {
			using first = begin("first", {});
			using second = begin("second", {});

			notStrictEqual(first.id, second.id);
		});

		it("should preserve the scope kind", () => {
			using handle = begin("test", {});

			strictEqual(handle.scope.kind, "scope");
		});

		it("should preserve the scope name", () => {
			using handle = begin("my-operation", {});

			strictEqual(handle.scope.name, "my-operation");
		});

		it("should preserve attributes", () => {
			const attributes = {
				something: "value",
			};

			using handle = begin("test", attributes);

			strictEqual(handle.scope.attributes, attributes);
		});

		it("should create a root scope when there is no current scope", () => {
			using handle = begin("root", {});

			ok(!handle.scope.parentId);
		});

		it("should create a child of the current scope", () => {
			using parent = begin("parent", {});
			using child = begin("child", {});

			strictEqual(child.scope.parentId, parent.id);
		});

		it("should, when kind is not specified, create a 'scope' scope", () => {
			using scope = begin("unspecified", {});

			strictEqual(scope.scope.kind, "scope");
		});

		describe(".setAttribute()", () => {
			it("should set the specified attribute", () => {
				using handle = begin("test", { a: 1 });

				handle.setAttribute("a", 2);
				strictEqual(handle.scope.attributes.a, 2);

				handle.setAttribute("b", 3);
				strictEqual(handle.scope.attributes.b, 3);
			});

			it("should return the attribute", () => {
				using handle = begin("test", { a: 1 });

				strictEqual(handle.setAttribute("a", 2), 2);
			});
		});

		describe(".end()", () => {
			it("should remove the scope from the active stack", () => {
				using handle = begin("test", {});

				strictEqual(currentScope(), handle.scope);

				handle.end();

				ok(!currentScope());
			});

			it("should be idempotent", () => {
				using handle = begin("test", {});

				handle.end();
				handle.end();

				ok(!currentScope());
			});

			it("should mark the handle as ended", () => {
				using handle = begin("test", {});

				ok(!handle.ended);

				handle.end();

				ok(handle.ended);
			});

			it("should support Symbol.dispose", () => {
				let handle;
				{
					using h = begin("test", {});
					handle = h;
				}

				ok(!currentScope());
				ok(handle.ended);
			});

			it("should not allow ending a non-current scope", () => {
				using parent = begin("parent", {});
				using _ = begin("child", {});

				throws(() => parent.end());
			});
		});
	});

	describe(".run()", () => {
		it("should execute the callback", () => {
			let called = false;

			run("test", () => {
				called = true;
			});

			ok(called);
		});

		it("should make the scope current inside the callback", () => {
			let scope: Scope | undefined = undefined;

			run("test", () => {
				scope = currentScope()!;
			});

			ok(scope !== null);
			strictEqual(scope!.name, "test");
		});

		it("should end the scope after a synchronous callback", () => {
			run("test", () => {
				strictEqual(currentScope()?.name, "test");
			});

			ok(!currentScope());
		});

		it("should restore the parent after the callback", () => {
			using parent = begin("parent", {});

			run("child", () => {
				strictEqual(currentScope()?.name, "child");
			});

			strictEqual(currentScope(), parent.scope);

			parent.end();
		});

		it("should return the callback result", () => {
			const result = run("test", () => 123);

			strictEqual(result, 123);
		});

		it("should end the scope when the callback throws", () => {
			throws(() =>
				run("test", () => {
					throw new Error("boom");
				}),
			);

			ok(!currentScope());
		});

		it("should, when kind is not specified, create a 'scope' scope", () => {
			run("unspecified", handle => {
				strictEqual(handle.scope.kind, "scope");
			});
		});

		it("should keep an async scope active until the callback finishes", async () => {
			let handle: ScopeHandle | undefined;

			const result = run("async", async h => {
				handle = h;
				await Promise.resolve();
				strictEqual(currentScope(), h.scope);
				return 123;
			});

			ok(handle);
			ok(!handle.ended);
			ok(!currentScope());

			strictEqual(await result, 123);
			ok(handle.ended);
			ok(!currentScope());
		});

		it("should end an async scope when the callback rejects", async () => {
			let handle: ScopeHandle | undefined;

			await rejects(
				run("async", async h => {
					handle = h;
					await Promise.resolve();
					throw "oops";
				}),
				/oops/,
			);

			ok(handle?.ended);
			ok(!currentScope());
		});
	});

	describe(".setKindAttribute()", () => {
		it("should set the attribute of the current scope of the kind", () => {
			using _ = begin("scope", "test", { a: 1 });
			using _2 = begin("test:ignore", "test", {});

			setKindAttribute("scope", "a", 2);

			strictEqual(currentScopeOf("scope")!.attributes.a, 2);
		});

		it("should return the attribute", () => {
			using _ = begin("test", { a: 1 });
			strictEqual(setKindAttribute("scope", "a", 2), 2);
		});
	});

	describe("nested scopes", () => {
		it("should create siblings rather than nesting completed scopes", () => {
			using parent = begin("parent", {});

			using first = begin("first", {});
			first.end();

			using second = begin("second", {});
			second.end();

			strictEqual(first.scope.parentId, parent.id);
			strictEqual(second.scope.parentId, parent.id);
		});

		it("should restore the parent after each child completes", () => {
			using parent = begin("parent", {});

			using first = begin("first", {});
			first.end();

			strictEqual(currentScope(), parent.scope);

			using second = begin("second", {});
			second.end();

			strictEqual(currentScope(), parent.scope);
		});
	});

	describe("async context", () => {
		it("should preserve the current scope across await when using run()", async () => {
			await run("test", async () => {
				const scope = currentScope();

				await Promise.resolve();

				strictEqual(currentScope(), scope);
			});

			ok(!currentScope());
		});

		it("should restore the parent after an async child finishes", async () => {
			await run("parent", async () => {
				const parent = currentScope();

				await run("child", async () => {
					await Promise.resolve();
					strictEqual(currentScope()?.name, "child");
				});

				strictEqual(currentScope(), parent);
			});

			ok(!currentScope());
		});

		it("should isolate concurrent scope branches", async () => {
			await run("root", async () => {
				const results = await Promise.all([
					run("a", async () => {
						await new Promise(resolve => setTimeout(resolve, 20));
						strictEqual(currentScope()?.name, "a");
						return currentScope()?.name;
					}),
					run("b", async () => {
						await Promise.resolve();
						strictEqual(currentScope()?.name, "b");
						return currentScope()?.name;
					}),
				]);

				deepStrictEqual(results, ["a", "b"]);
				strictEqual(currentScope()?.name, "root");
			});

			ok(!currentScope());
		});
	});
});
