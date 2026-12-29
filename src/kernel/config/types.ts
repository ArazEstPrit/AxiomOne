import type { PlainDate, PlainDateTime, PlainTime } from "#utils/dates";
import type { HasDefault, Infer, Schema } from "#utils/schema";

export interface ConfigMap {}

export type Config = Required<ConfigMap>;

export type ConfigField = keyof Config;

export type ConfigDefinition = Record<ConfigField, Schema>;

type MissingDefaults<S, Path extends string = ""> = S extends {
	readonly metadata: { readonly kind: "object"; readonly shape: infer Shape };
}
	? {
			[K in keyof Shape & string]: MissingDefaults<
				Shape[K],
				Path extends "" ? K : `${Path}.${K}`
			>;
		}[keyof Shape & string]
	: S extends HasDefault
		? never
		: Path extends ""
			? "(the schema itself)"
			: Path;

export type CheckConfigSchema<F extends ConfigField, S extends Schema> = [
	MissingDefaults<S>,
] extends [never]
	? [Infer<S>] extends [Config[F]]
		? unknown
		: `schema does not match ConfigMap entry: ${F}`
	: `missing .default() on: ${MissingDefaults<S>}`;

// Instead of just using never, we can use string literals with type error messages for better dx
// I should probably do this everywhere else TODO

export type ConfigInput<T> = T extends
	readonly unknown[] | PlainDate | PlainDateTime | PlainTime
	? T
	: T extends object
		? string extends keyof T
			? T
			: { [K in keyof T]?: ConfigInput<T[K]> }
		: T;
