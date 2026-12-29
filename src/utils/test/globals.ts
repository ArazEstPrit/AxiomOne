declare global {
	interface __test {
		active: true;
	}

	var __test: __test;
}

export function initTestGlobal() {
	if (!global.__test || typeof global.__test !== "object")
		global.__test = { active: true } as __test;
}

export function assertTestGlobal() {
	if (!__test?.active) throw new Error("Not in a testing environment!"); // TODO maybe special error?
}
