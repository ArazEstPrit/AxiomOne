import { APP_PATH, file, join } from "#kernel/fs";
import { trycatch } from "#utils";
import {
	ConfigError,
	ConfigFieldMultipleOptionsError,
	ConfigFieldNotAnOptionError,
	ConfigFieldTypeError,
	InvalidConfigFieldError,
} from "./errors.ts";
import type {
	Config,
	ConfigDefinition,
	ConfigDefinitionForGroup,
	ConfigField,
	ConfigGroup,
} from "./types.ts";

// There are a lot of 'as never's in the code which I cant be bothered to deal
// with. TODO

export const CONFIG_PATH = join(APP_PATH, "./config.json");

const configDefinitions = {} as ConfigDefinition;

const config = {} as Partial<Config>;

export async function loadConfig(): Promise<ConfigError[]> {
	const rawConfig = (await file(CONFIG_PATH).jsonOr({})) as Partial<Config>;
	const errors = [] as ConfigError[];

	for (const key in config) delete config[key as ConfigField];

	for (const key in configDefinitions) {
		trycatch(
			() =>
				setConfigField(
					key as ConfigField,
					rawConfig[key as ConfigField],
				),
			err => errors.push(err as ConfigError),
		);
	}

	return errors;
}

export function defineConfig<
	G extends ConfigGroup,
	D extends ConfigDefinitionForGroup<G>,
>(group: G, con: D) {
	for (const key in con) {
		configDefinitions[`${group}/${key as string}` as ConfigField] = con[
			key
		] as never; // Typescript is dumb;
	}
}

export function getConfigDefinitions() {
	return configDefinitions; // TODO freeze this idk
}

export function setConfigField<F extends ConfigField>(
	field: F,
	value?: Config[F],
) {
	const def = configDefinitions[field];

	if (value !== undefined) {
		if (
			(def.type == "string" && typeof value != "string") ||
			(def.type == "number" && typeof value != "number") ||
			(def.type == "boolean" && typeof value != "boolean")
		)
			throw new ConfigFieldTypeError(field);

		if (def.type == "select") {
			const options = def.options.map(o => o.value);

			const selected = Array.isArray(value) ? value : [value];

			if (!def.multiple && selected.length > 1)
				throw new ConfigFieldMultipleOptionsError(field);

			for (const s of selected)
				if (!options.includes(s as never))
					throw new ConfigFieldNotAnOptionError(field, s, options);

			if (def.multiple) value = selected as never;
		}

		if (def.validate) {
			const result = def.validate(value as never);
			if (result !== true)
				throw new InvalidConfigFieldError(field, result);
		}

		config[field] = value;
	}
}

export function getConfigField<F extends ConfigField>(
	field: F,
): Readonly<Config[F]> {
	return Object.freeze(
		config[field] ?? configDefinitions[field].default,
	) as Readonly<Config[F]>;
}

export function __resetState() {
	if (!__test?.active) throw new Error("Not in a testing environment!");

	for (const key in config) delete config[key as ConfigField];
	for (const key in configDefinitions)
		delete configDefinitions[key as ConfigField];
}
