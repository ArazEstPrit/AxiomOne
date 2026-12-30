import type { ModuleManifest, ModuleSetupStage } from "./types.ts";

export class ModuleSetupActiveError extends Error {
	constructor() {
		super("Module setup is already running!");
	}
}

export class ModuleSetupError extends Error {
	stage: ModuleSetupStage;
	module: string;
	constructor(
		message: string,
		module: string,
		stage: ModuleSetupStage,
		cause?: unknown,
	) {
		super(message, { cause });
		this.stage = stage;
		this.module = module;
		this.name = new.target.name;
	}
}

export class ModuleDiscoveryError extends ModuleSetupError {
	constructor(module: string, cause?: unknown) {
		super(
			`Failed to discover module "${module}"`,
			module,
			"discovery",
			cause,
		);
	}
}

export class ModuleValidationError extends ModuleSetupError {
	constructor(message: string, module: string, cause?: unknown) {
		super(message, module, "validation", cause);
	}
}

export class ManifestMissingFieldError extends ModuleValidationError {
	constructor(module: string, field: keyof ModuleManifest) {
		super(
			`Manifest for module "${module}" is missing required field "${field}"`,
			module,
		);
	}
}

export class ManifestNameMismatchError extends ModuleValidationError {
	constructor(dirName: string, manifestName: string) {
		super(
			`Manifest name "${manifestName}" does not match folder name "${dirName}"`,
			dirName,
		);
	}
}

export class ModuleLoadError extends ModuleSetupError {
	constructor(module: string, cause?: unknown) {
		super(`Failed to load module "${module}"`, module, "loading", cause);
	}
}

export class EntryPointNotFoundError extends ModuleLoadError {
	constructor(module: string, entry: string) {
		super(module);
		this.message = `Manifest entry file "${entry}" not found for module "${module}"`;
	}
}

export class EntryPointMissingInitError extends ModuleLoadError {
	constructor(module: string) {
		super(module);
		this.message = `Entry point for module "${module}" does not export an 'init' function`;
	}
}

export class ModuleInitializationError extends ModuleSetupError {
	constructor(module: string, cause?: unknown) {
		super(
			`Initialization failed for module "${module}"`,
			module,
			"initialization",
			cause,
		);
	}
}
