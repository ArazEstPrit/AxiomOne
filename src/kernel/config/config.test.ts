import { after, before, beforeEach, describe, it } from "node:test";
import {
	__resetState,
	CONFIG_PATH,
	defineConfig,
	getConfigDefinitions,
	getConfigField,
	loadConfig,
	setConfigField,
} from "./config.ts";
import { backupPath, initTestGlobal, restorePath } from "#utils";
import { file } from "#kernel/fs";
import { deepStrictEqual, doesNotThrow, ok, throws } from "assert";
import {
	ConfigFieldMultipleOptionsError,
	ConfigFieldNotAnOptionError,
	ConfigFieldTypeError,
	InvalidConfigFieldError,
} from "./errors.ts";

declare module "#kernel/config" {
	export interface ConfigMap {
		"test/a": string;
		"test/b": number;
		"test/c": boolean;
		"test/d": string[];
		"test/e": string;
	}
}

describe("Kernel.Config", () => {
	before(() => {
		initTestGlobal();
		backupPath(CONFIG_PATH);
	});

	after(() => {
		restorePath(CONFIG_PATH);
	});

	beforeEach(() => {
		__resetState();
	});

	describe(".loadConfig()", () => {
		beforeEach(() => {
			defineConfig("test", {
				a: {
					type: "string",
					default: "a",
					validate: a => a != "asd",
				},
				b: {
					type: "number",
					default: 0,
					validate: a => a % 2 == 0,
				},
				c: { type: "boolean", default: false },
				d: {
					type: "select",
					default: [],
					multiple: true,
					options: [
						{ value: "a", displayName: "a" },
						{ value: "b", displayName: "b" },
						{ value: "c", displayName: "c" },
					],
				},
				e: {
					type: "select",
					default: "a",
					options: [
						{ value: "a", displayName: "a" },
						{ value: "b", displayName: "b" },
						{ value: "c", displayName: "c" },
					],
				},
			});
		});

		it("should read the config.json file", async () => {
			await file(CONFIG_PATH).writeJson({
				"test/a": "b",
				"test/b": 122,
				"test/c": true,
				"test/d": ["a", "b"],
			});

			const errors = await loadConfig();

			deepStrictEqual(errors, []);
		});

		it("should return all errors", async () => {
			await file(CONFIG_PATH).writeJson({
				"test/a": "asd",
				"test/c": "lol",
				"test/d": ["d"],
			});

			const errors = await loadConfig();

			ok(
				errors.some(e => e instanceof InvalidConfigFieldError) &&
					errors.some(e => e instanceof ConfigFieldTypeError) &&
					errors.some(e => e instanceof ConfigFieldNotAnOptionError),
			);
		});
	});

	describe(".defineConfig()", () => {
		it("should resolve field name to group", () => {
			defineConfig("test", {
				a: {
					type: "string",
					default: "a",
					validate: a => a != "asd",
				},
				b: {
					type: "number",
					default: 0,
					validate: a => a % 2 == 0,
				},
				c: { type: "boolean", default: false },
				d: {
					type: "select",
					default: [],
					multiple: true,
					options: [
						{ value: "a", displayName: "a" },
						{ value: "b", displayName: "b" },
						{ value: "c", displayName: "c" },
					],
				},
				e: {
					type: "select",
					default: "a",
					options: [
						{ value: "a", displayName: "a" },
						{ value: "b", displayName: "b" },
						{ value: "c", displayName: "c" },
					],
				},
			});

			const defs = getConfigDefinitions();

			ok(
				defs["test/a"] &&
					defs["test/b"] &&
					defs["test/c"] &&
					defs["test/d"] &&
					defs["test/e"],
			);
		});
	});

	describe(".setConfigField()", () => {
		beforeEach(() => {
			//@ts-expect-error
			defineConfig("test", {
				a: {
					type: "string",
					default: "a",
					validate: a => a != "asd",
				},
				d: {
					type: "select",
					default: [],
					multiple: true,
					options: [
						{ value: "a", displayName: "a" },
						{ value: "b", displayName: "b" },
						{ value: "c", displayName: "c" },
					],
				},
				e: {
					type: "select",
					default: "a",
					options: [
						{ value: "a", displayName: "a" },
						{ value: "b", displayName: "b" },
						{ value: "c", displayName: "c" },
					],
				},
			});
		});

		it("should set the value if valid", () => {
			setConfigField("test/a", "fghj");

			deepStrictEqual(getConfigField("test/a"), "fghj");
		});

		it("should throw an error if the value is of wrong type", () => {
			//@ts-expect-error
			throws(() => setConfigField("test/a", 123), ConfigFieldTypeError);
		});

		it("should throw an error if the value is invalid", () => {
			throws(
				() => setConfigField("test/a", "asd"),
				InvalidConfigFieldError,
			);
		});

		it("should throw an error if multiple values are selected when 'multiple: false'", () => {
			throws(
				//@ts-expect-error
				() => setConfigField("test/e", ["a", "b"]),
				ConfigFieldMultipleOptionsError,
			);
		});

		it("should normalize single selection into array when 'multiple: true'", () => {
			//@ts-expect-error
			doesNotThrow(() => setConfigField("test/d", "a"));

			deepStrictEqual(getConfigField("test/d"), ["a"]);
		});
	});

	describe(".getConfigField()", () => {
		beforeEach(() => {
			//@ts-expect-error
			defineConfig("test", {
				a: {
					type: "string",
					default: "a",
				},
			});
		});

		it("should provide field value", () => {
			setConfigField("test/a", "asd");

			deepStrictEqual(getConfigField("test/a"), "asd");
		});

		it("should provide default value if not specified", () => {
			deepStrictEqual(getConfigField("test/a"), "a");
		});
	});
});
