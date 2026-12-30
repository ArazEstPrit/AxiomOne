import { describe, it, before, beforeEach } from "node:test";
import {
	__resetState,
	call,
	getActionInfo,
	getActionNames,
	getAllActionInfo,
	register,
} from "./actions.ts";
import type { ActionDefinition } from "./types.ts";
import { deepStrictEqual, ok, strictEqual } from "assert";
import { initTestGlobal } from "#utils/test";
import { ActionError, ActionNotFoundError, ArgumentError } from "./errors.ts";
import { s, SchemaValidationError } from "#utils/schema";

declare module "#kernel/actions" {
	interface ActionMap {
		"test:actions:dummy": ActionDefinition<void, void>;
		"test:actions:params": ActionDefinition<{ a: number }, void>;
		"test:actions:optional": ActionDefinition<{ a?: number }, void>;
		"test:actions:result": ActionDefinition<void, string>;
		"test:actions:async": ActionDefinition<void, Promise<number>>;
		"test:actions:object": ActionDefinition<
			{
				a: {
					a?: number;
					b: number;
				};
				b?: {
					a: number;
					b?: number;
				};
			},
			void
		>;
		"test:actions:array": ActionDefinition<
			{
				a: number[];
				b?: number[];
			},
			void
		>;
		"test:actions:nested": ActionDefinition<
			{
				a: {
					a?: number;
					b: number;
				}[];
			},
			void
		>;
	}
}

describe("Kernel.Actions", () => {
	before(() => {
		initTestGlobal();
	});

	beforeEach(() => {
		__resetState();
	});

	describe(".register()", () => {
		it("should register action", () => {
			register({
				name: "test:actions:dummy",
				arguments: s.void(),
				result: s.void(),
				execute() {},
			});

			ok(getActionInfo("test:actions:dummy"));
		});

		// Do we want this? Ignoring re-registers could be limiting (how?), and
		// overriding would allow stuff like a module wrapping another module's
		// action by overriding it, but shouldn't that be an explicit part of
		// the API, instead of a side effect? Having a dedicated wrap function
		// would provide better traceability, or maybe said traceability should
		// be done by this function (i.e. the subsystem remembers overridden
		// actions)
		it("should override action on re-register", () => {
			register({
				name: "test:actions:dummy",
				description: "1",
				arguments: s.void(),
				result: s.void(),
				execute() {},
			});
			register({
				name: "test:actions:dummy",
				description: "2",
				arguments: s.void(),
				result: s.void(),
				execute() {},
			});

			strictEqual(getActionInfo("test:actions:dummy")?.description, "2");
		});
	});

	describe(".call()", () => {
		it("should trigger action handler", () => {
			let run = false;
			register({
				name: "test:actions:dummy",
				arguments: s.void(),
				result: s.void(),
				execute() {
					run = true;
				},
			});

			call("test:actions:dummy");
			ok(run);
		});

		it("should handle throwing handler and return error", () => {
			register({
				name: "test:actions:dummy",
				arguments: s.void(),
				result: s.void(),
				execute() {
					throw "oops";
				},
			});

			const res = call("test:actions:dummy");
			ok(!res.success);
			ok(res.error && res.error instanceof ActionError);
			strictEqual(res.error.cause, "oops");
		});

		it("should return action result promise if action is async", async () => {
			register({
				name: "test:actions:async",
				arguments: s.void(),
				result: s.number(),
				async execute() {
					await new Promise<void>(res => setTimeout(res, 300));
					return 3;
				},
			});

			const res = call("test:actions:async");

			ok(res instanceof Promise);
			const awaited = await res;
			ok(awaited.success);
			strictEqual(awaited.data, 3);
		});

		it("should return validation error synchronously even if action is async", () => {
			register({
				name: "test:actions:async",
				arguments: s.void(),
				result: s.number(),
				async execute() {
					await new Promise<void>(res => setTimeout(res, 300));
					return 3;
				},
			});

			//@ts-expect-error
			const res = call("test:actions:async", 123);

			ok(!(res instanceof Promise));
			ok(!res.success);
		});

		it("should return action result", () => {
			register({
				name: "test:actions:result",
				arguments: s.void(),
				result: s.string(),
				execute() {
					return "lol";
				},
			});

			const res = call("test:actions:result");
			ok(res);
			ok(res.success);
			deepStrictEqual(res.data, "lol");
		});

		it("should return error if action doesn't exist", () => {
			const res = call("test:actions:dummy");

			ok(!res.success);
			ok(res.error && res.error instanceof ActionNotFoundError);
		});

		it("should pass parameters to action handler", () => {
			let b;
			register({
				name: "test:actions:params",
				arguments: s.object({ a: s.number() }),
				result: s.void(),
				execute(params) {
					b = params.a;
				},
			});

			call("test:actions:params", { a: 3 });
			strictEqual(b, 3);
		});

		it("should not trigger handler if required parameters aren't provided", () => {
			let run = false;
			register({
				name: "test:actions:params",
				arguments: s.object({ a: s.number() }),
				result: s.void(),
				execute() {
					run = true;
				},
			});

			const res = call("test:actions:params", { a: undefined as any });
			ok(!run && !res.success);
			ok(res.error instanceof ArgumentError);
			ok(res.error.cause instanceof SchemaValidationError);
		});

		it("should not trigger handler if required parameters are invalid", () => {
			let runC = 0;
			register({
				name: "test:actions:params",
				arguments: s.object({ a: s.number().validate(val => val > 0) }),
				result: s.void(),
				execute() {
					runC++;
				},
			});

			call("test:actions:params", { a: -1 });
			call("test:actions:params", { a: 3 });
			strictEqual(runC, 1);
		});

		// These parameter validation tests are redundant because we're just
		// testing the schema system again, but ill still keep them, cuz why not
		it("should not trigger handler if optional parameters are invalid", () => {
			let runC = 0;
			register({
				name: "test:actions:optional",
				arguments: s.object({
					a: s
						.number()
						.validate(val => val > 0)
						.optional(),
				}),
				result: s.void(),
				execute() {
					runC++;
				},
			});

			call("test:actions:optional", { a: -1 });
			call("test:actions:optional", { a: 3 });
			strictEqual(runC, 1);
		});

		it("should handle invalid parameter types", () => {
			let runC = 0;
			register({
				name: "test:actions:params",
				arguments: s.object({
					a: s.number().validate(val => val > 0),
				}),
				result: s.void(),
				execute() {
					runC++;
				},
			});

			// @ts-expect-error
			call("test:actions:params", { a: "asdasd" });
			call("test:actions:params", { a: 3 });
			strictEqual(runC, 1);
		});

		it("should catch throwing validators and not run action", () => {
			let runC = 0;
			register({
				name: "test:actions:params",
				arguments: s.object({
					a: s.number().validate(() => {
						throw "oops";
					}),
				}),
				result: s.void(),
				execute() {
					runC++;
				},
			});

			call("test:actions:params", { a: -1 });
			call("test:actions:params", { a: 3 });
			strictEqual(runC, 0);
		});

		it("should validate array and array items", () => {
			let runC = 0;
			register({
				name: "test:actions:array",
				arguments: s.object({
					a: s
						.array(
							s
								.number()
								.validate(n => n % 2 == 0, "Must be even"),
						)
						.validate(arr => arr.length == 2, "Wrong length"),
					b: s
						.array(
							s
								.number()
								.validate(n => n % 2 == 0, "Must be even"),
						)
						.validate(arr => arr.length == 2, "Wrong length")
						.optional(),
				}),
				result: s.void(),
				execute() {
					runC++;
				},
			});

			call("test:actions:array", {
				a: [2, 4],
				b: [4, 6],
			});

			call("test:actions:array", {
				a: [2, 3],
			});

			call("test:actions:array", {
				a: [2, 4, 6],
			});

			call("test:actions:array", {
				a: [2, 4],
				b: [1, 2],
			});

			call("test:actions:array", {
				a: [2, 4],
				b: [2, 8, 4],
			});

			deepStrictEqual(runC, 1);
		});

		it("should validate object and object fields", () => {
			let runC = 0;
			register({
				name: "test:actions:object",
				arguments: s.object({
					a: s
						.object({
							a: s
								.number()
								.validate(n => n % 2 == 0)
								.optional(),
							b: s.number().validate(n => n < 5),
						})
						.validate(({ a, b }) => (a || 0) + b == 10),
					b: s
						.object({
							a: s.number().validate(n => n % 2 == 0),
							b: s
								.number()
								.validate(n => n < 5)
								.optional(),
						})
						.validate(({ a, b }) => a + (b || 0) == 10)
						.optional(),
				}),
				result: s.void(),
				execute() {
					runC++;
				},
			});

			// All valid
			call("test:actions:object", {
				a: { a: 8, b: 2 },
				b: { a: 6, b: 4 },
			});

			// a.a invalid
			call("test:actions:object", {
				a: { a: 7, b: 3 },
				b: { a: 6, b: 4 },
			});

			// a.b invalid
			call("test:actions:object", {
				a: { a: 4, b: 6 },
				b: { a: 6, b: 4 },
			});

			// a invalid
			call("test:actions:object", {
				a: { a: 2, b: 3 },
			});

			// b.a invalid
			call("test:actions:object", {
				a: { a: 8, b: 2 },
				b: { a: 7, b: 3 },
			});

			// b.b invalid
			call("test:actions:object", {
				a: { a: 8, b: 2 },
				b: { a: 4, b: 6 },
			});

			// b invalid
			call("test:actions:object", {
				a: { a: 8, b: 2 },
				b: { a: 2, b: 3 },
			});

			deepStrictEqual(runC, 1);
		});

		it("should validate nested objects and arrays", () => {
			let runC = 0;
			register({
				name: "test:actions:nested",
				arguments: s.object({
					a: s
						.array(
							s
								.object({
									a: s
										.number()
										.validate(n => n % 2 == 0)
										.optional(),
									b: s.number().validate(n => n < 5),
								})
								.validate(({ a, b }) => (a || 0) + b == 10),
						)
						.validate(a => a.length == 2),
				}),
				result: s.void(),
				execute() {
					runC++;
				},
			});

			// Valid
			call("test:actions:nested", {
				a: [
					{ a: 8, b: 2 },
					{ a: 8, b: 2 },
				],
			});

			// a invalid
			call("test:actions:nested", {
				a: [{ a: 8, b: 2 }],
			});

			// a[0] invalid
			call("test:actions:nested", {
				a: [
					{ a: 4, b: 2 },
					{ a: 8, b: 2 },
				],
			});

			// a[1] invalid
			call("test:actions:nested", {
				a: [
					{ a: 8, b: 2 },
					{ a: 6, b: 2 },
				],
			});

			// a.a invalid
			call("test:actions:nested", {
				a: [
					{ a: 7, b: 3 },
					{ a: 8, b: 2 },
				],
			});

			// a.b invalid
			call("test:actions:nested", {
				a: [
					{ a: 8, b: 2 },
					{ a: 4, b: 6 },
				],
			});

			strictEqual(runC, 1);
		});

		// TODO: figure out if recursion prevention and stuff should be done
	});

	describe(".getActionInfo()", () => {
		it("should return action info", () => {
			// deepStrictEqual doesnt like objects with functions
			const a = s.object({
				a: s.number().meta({ title: "A", description: "a" }),
			});
			const v = s.void();

			register({
				name: "test:actions:params",
				displayName: "params",
				description: "1",
				arguments: a,
				result: v,
				execute() {},
			});

			const info = getActionInfo("test:actions:params");
			ok(info);
			deepStrictEqual(info, {
				name: "test:actions:params",
				displayName: "params",
				description: "1",
				arguments: a,
				result: v,
			});
		});

		it("should return null if action doesn't exist", () => {
			deepStrictEqual(getActionInfo("test:actions:dummy"), null);
		});
	});

	describe(".getActionNames()", () => {
		it("should return registed actions' names", () => {
			deepStrictEqual(getActionNames(), []);
			register({
				name: "test:actions:dummy",
				arguments: s.void(),
				result: s.void(),
				execute() {},
			});
			deepStrictEqual(getActionNames(), ["test:actions:dummy"]);
			register({
				name: "test:actions:params",
				arguments: s.object({ a: s.number() }),
				result: s.void(),
				execute() {},
			});
			deepStrictEqual(getActionNames(), [
				"test:actions:dummy",
				"test:actions:params",
			]);
		});
	});

	describe(".getAllActionInfo()", () => {
		it("should return registed actions' info", () => {
			deepStrictEqual(getAllActionInfo(), []);
			const v = s.void();
			register({
				name: "test:actions:dummy",
				arguments: v,
				result: v,
				execute() {},
			});
			deepStrictEqual(getAllActionInfo(), [
				{
					name: "test:actions:dummy",
					arguments: v,
					result: v,
				},
			]);
			const o = s.object({ a: s.number() });
			register({
				name: "test:actions:params",
				arguments: o,
				result: v,
				execute() {},
			});
			deepStrictEqual(getAllActionInfo(), [
				{
					name: "test:actions:dummy",
					arguments: v,
					result: v,
				},
				{
					name: "test:actions:params",
					arguments: o,
					result: v,
				},
			]);
		});
	});
});
