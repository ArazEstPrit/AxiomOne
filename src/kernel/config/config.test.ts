import { after, before, beforeEach, describe, it } from "node:test";
import {
	__resetState,
	CONFIG_PATH,
	defineConfig,
	getConfigDefinitions,
	getConfigField,
	loadConfig,
} from "./config.ts";
import { backupPath, initTestGlobal, restorePath } from "#utils/test";
import { file } from "#kernel/fs";
import { deepStrictEqual, ok, strictEqual, throws } from "assert";
import { ConfigFieldError } from "./errors.ts";
import { s, type Infer } from "#utils/schema";

const CONFIG = s.object({
	a: s
		.string()
		.default("a")
		.validate(a => a != "asd"),
	b: s
		.number()
		.default(0)
		.validate(b => b % 2 == 0),
	c: s.boolean().default(false),
	d: s.array(s.enum(["a", "b", "c"])).default([]),
	e: s.enum(["a", "b", "c"]).default("a"),
	n: s
		.object({ x: s.number().default(1), y: s.number().default(2) })
		.validate(n => n.x < n.y),
});

const OTHER = s.object({ flag: s.boolean().default(false) });

const DEFAULTS = { a: "a", b: 0, c: false, d: [], e: "a", n: { x: 1, y: 2 } };

declare module "#kernel/config" {
	export interface ConfigMap {
		test: Infer<typeof CONFIG>;
		other: Infer<typeof OTHER>;
	}
}

describe("Kernel.Config", () => {
	before(async () => {
		initTestGlobal();
		await backupPath(CONFIG_PATH);
	});

	after(async () => {
		await restorePath(CONFIG_PATH);
	});

	beforeEach(() => {
		__resetState();
	});

	describe(".defineConfig()", () => {
		it("should register the schema", () => {
			defineConfig("test", CONFIG);

			ok("test" in getConfigDefinitions());
		});

		it("should resolve with loaded config immediately", async () => {
			await file(CONFIG_PATH).writeJson({
				test: { a: "b" },
			});

			await loadConfig();

			defineConfig("test", CONFIG);

			deepStrictEqual(getConfigField("test"), {
				...DEFAULTS,
				a: "b",
			});
		});

		it("should reject a schema with a missing default", () => {
			const bad = s.object({ a: s.string() });

			// @ts-expect-error
			throws(() => defineConfig("test", bad));
		});
	});

	describe(".loadConfig()", () => {
		beforeEach(() => {
			defineConfig("test", CONFIG);
		});

		it("should read the config.json file", async () => {
			await file(CONFIG_PATH).writeJson({
				test: { a: "b", b: 122, c: true, d: ["a", "b"] },
			});

			deepStrictEqual(await loadConfig(), []);
			deepStrictEqual(getConfigField("test"), {
				a: "b",
				b: 122,
				c: true,
				d: ["a", "b"],
				e: "a",
				n: { x: 1, y: 2 },
			});
		});

		it("should report an invalid entry and use its defaults", async () => {
			await file(CONFIG_PATH).writeJson({
				test: { a: "asd", b: 2, c: "lol", d: ["d"] },
			});

			const errors = await loadConfig();

			strictEqual(errors.length, 1);
			ok(errors[0] instanceof ConfigFieldError);
			deepStrictEqual(getConfigField("test"), DEFAULTS);
		});

		it("should fill in the rest of a nested object", async () => {
			await file(CONFIG_PATH).writeJson({ test: { n: { x: 0 } } });

			deepStrictEqual(await loadConfig(), []);
			deepStrictEqual(getConfigField("test").n, { x: 0, y: 2 });
		});

		it("should run validators on nested objects", async () => {
			await file(CONFIG_PATH).writeJson({ test: { n: { x: 5 } } });

			strictEqual((await loadConfig()).length, 1);
		});

		it("should keep other entries when one is invalid", async () => {
			defineConfig("other", OTHER);
			await file(CONFIG_PATH).writeJson({
				test: { a: "asd" },
				other: { flag: true },
			});

			strictEqual((await loadConfig()).length, 1);
			strictEqual(getConfigField("other").flag, true);
		});

		it("should drop values removed from the file", async () => {
			await file(CONFIG_PATH).writeJson({ test: { a: "b" } });
			await loadConfig();
			await file(CONFIG_PATH).writeJson({});
			await loadConfig();

			deepStrictEqual(getConfigField("test"), DEFAULTS);
		});
	});
});
