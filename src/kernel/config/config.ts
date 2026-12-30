import { APP_PATH, file, join } from "#kernel/fs";
import { freezeCopy, isPlainObject, trycatch } from "#utils";
import { s, type Schema, type SchemaMetadata, type Shape } from "#utils/schema";
import { assertTestGlobal } from "#utils/test";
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
const rawValues = new Map<string, unknown>();

export function defineConfig<F extends ConfigField, S extends Schema>(
	field: F,
	schema: CheckConfigSchema<F, S> & S,
) {
	definitions.set(field, schema);
	// TODO!! how are invalid config values propagated?
	// It doesn't make sense for this function to throw it. The only place where
	// it makes sense is in loadConfig, but by the time modules define config
	// fields, that has already run!
	resolveConfigField(field, schema);
}

export async function loadConfig(): Promise<ConfigError[]> {
	const errors: ConfigError[] = [];
	const raw = await trycatch(
		async () =>
			// Use schema inline here to make sure config is an object
			s.record(s.unknown()).parse(await file(CONFIG_PATH).jsonOr({})),
		e => void errors.push(new ConfigFileError(CONFIG_PATH, e)),
	);
	if (errors.length != 0) return errors;

	rawValues.clear();
	for (const key in raw) rawValues.set(key, raw[key]);

	for (const [field, schema] of definitions)
		errors.push(...resolveConfigField(field, schema));

	return errors;
}

// This only returns 1 error, but the return type is an array for convenience.
export function resolveConfigField(
	field: ConfigField,
	schema: Schema,
): ConfigFieldError[] {
	const err = [];
	let parsed = schema.safeParse(fillObjects(schema, rawValues.get(field)));

	if (!parsed.success) {
		err.push(
			new ConfigFieldError(parsed.error.message, field, parsed.error),
		);
		parsed = schema.safeParse(fillObjects(schema, undefined));
	}

	if (parsed.success) values.set(field, freezeCopy(parsed.result));
	else throw parsed.error;
	return err;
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
	assertTestGlobal();

	definitions.clear();
	values.clear();
	rawValues.clear();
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
