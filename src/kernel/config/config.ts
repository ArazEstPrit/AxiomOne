import { APP_PATH, file, join } from "#kernel/fs";
import { freezeCopy, isPlainObject, trycatch } from "#utils";
import type { Schema, SchemaMetadata, Shape } from "#utils/schema";
import { ConfigError, ConfigFieldError, ConfigFileError } from "./errors.ts";
import type {
	CheckConfigSchema,
	Config,
	ConfigDefinition,
	ConfigField,
} from "./types.ts";

export const CONFIG_PATH = join(APP_PATH, "config.json");

const definitions = new Map<ConfigField, Schema>();
const values = new Map<ConfigField, unknown>();

export function defineConfig<F extends ConfigField, S extends Schema>(
	field: F,
	schema: CheckConfigSchema<F, S> & S,
) {
	definitions.set(field, schema);
	values.set(field, freezeCopy(schema.parse(fillObjects(schema, undefined))));
}

export async function loadConfig(): Promise<ConfigError[]> {
	const errors: ConfigError[] = [];
	const raw = await trycatch(
		() => file(CONFIG_PATH).jsonOr({}),
		e => errors.push(new ConfigFileError(CONFIG_PATH, e)),
	);
	if (errors.length != 0) return errors;

	for (const [field, schema] of definitions) {
		let parsed = schema.safeParse(
			fillObjects(schema, (raw as Record<string, unknown>)[field]),
		);

		if (!parsed.success) {
			errors.push(
				new ConfigFieldError(parsed.error.message, field, parsed.error),
			);
			parsed = schema.safeParse(fillObjects(schema, undefined));
		}

		if (parsed.success) values.set(field, freezeCopy(parsed.result));
	}

	return errors;
}

export function getConfigField<F extends ConfigField>(
	field: F,
): Readonly<Config[F]> {
	return values.get(field) as Readonly<Config[F]>;
}

export function getConfigDefinitions(): Readonly<ConfigDefinition> {
	return Object.freeze(Object.fromEntries(definitions)) as ConfigDefinition;
}

export function __resetState() {
	if (!__test?.active) throw new Error("Not in a testing environment!");

	definitions.clear();
	values.clear();
}

function fillObjects(schema: Schema, value: unknown): unknown {
	const metadata = schema.metadata as SchemaMetadata<unknown> & {
		shape?: Shape;
	};
	if (metadata.kind !== "object") return value;

	if (value === undefined) {
		const fallback = metadata.default;
		value = (typeof fallback === "function" ? fallback() : fallback) ?? {};
	}
	if (!isPlainObject(value)) return value;

	const result: Record<string, unknown> = { ...value };
	for (const [key, child] of Object.entries(metadata.shape!)) {
		const filled = fillObjects(child, result[key]);
		if (filled !== undefined) result[key] = filled;
	}

	return result;
}
