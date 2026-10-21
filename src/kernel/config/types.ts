export interface ConfigMap {}

export type Config = Partial<ConfigMap>;

export type HasNoDivider<T extends string> = T extends `${string}/${string}`
	? never
	: T;

// Standalone group keys are ignored
type isStandaloneGroup<G extends keyof ConfigMap> = keyof ConfigMap &
	`${G}/${string}` extends never
	? never
	: G;

type StandaloneGroups = {
	[K in keyof ConfigMap]: isStandaloneGroup<K>;
}[keyof ConfigMap];

export type ConfigField = Exclude<keyof ConfigMap, StandaloneGroups>;

type AddGroup<T extends string> = T extends `${infer A}/${infer B}`
	? T extends `${HasNoDivider<A>}/${B}`
		? A
		: AddGroup<A>
	: never;

export type ConfigGroup = AddGroup<ConfigField>;

type ConfigFieldValue = string | number | boolean;

interface BaseConfigDefinition<T> {
	displayName?: string;
	description?: string;
	placeholder?: string;
	default: T;
	validate?: (val: T) => boolean | string;
}

interface StringConfigDefinition extends BaseConfigDefinition<string> {
	type: "string";
}

interface NumberConfigDefinition extends BaseConfigDefinition<number> {
	type: "number";
}

interface BooleanConfigDefinition extends BaseConfigDefinition<boolean> {
	type: "boolean";
}

type SelectConfigDefinition<T extends ConfigFieldValue | ConfigFieldValue[]> =
	BaseConfigDefinition<T> & {
		type: "select";
		options: {
			value: T extends Array<infer A> ? A : T;
			displayName: string;
			description?: string;
		}[];
	} & (T extends Array<unknown> ? { multiple: true } : { multiple?: false });

// TODO time/dates?
type ConfigFieldDefinition<
	T extends ConfigFieldValue | ConfigFieldValue[] = ConfigFieldValue,
> =
	| (T extends string
			? StringConfigDefinition
			: T extends number
				? NumberConfigDefinition
				: T extends boolean
					? BooleanConfigDefinition
					: never)
	| SelectConfigDefinition<T>;

export type ConfigDefinitionFor<F extends ConfigField> = ConfigFieldDefinition<
	ConfigMap[F]
>;

export type ConfigDefinitionForGroup<G extends ConfigGroup> = {
	[
		K in ConfigField as K extends `${G}/${infer F}` ? F : never
	]: ConfigDefinitionFor<K>;
};

export type ConfigDefinition = { [K in ConfigField]: ConfigDefinitionFor<K> };
