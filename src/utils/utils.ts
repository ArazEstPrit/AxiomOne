import { getCallSites } from "util";

export function arrMax<T>(arr: T[], map: (a: T) => number): T | null {
	let val = null;
	let max = Number.NEGATIVE_INFINITY;

	for (const a of arr) {
		if (map(a) > max) {
			max = map(a);
			val = a;
		}
	}

	return val!;
}

export function fac(n: number): number {
	return n == 0 ? 1 : n * fac(n - 1);
}

export function nCr(n: number, r: number) {
	return fac(n) / (fac(r) * fac(n - r));
}

export async function runWithTimeout(
	fn: () => Promise<unknown>,
	timeout: number,
	rejection: unknown,
): Promise<void> {
	let timeoutId: NodeJS.Timeout;
	(await Promise.race([
		fn(),
		new Promise(
			(_, rej) =>
				(timeoutId = setTimeout(() => {
					rej(rejection);
				}, timeout)),
		),
	]).finally(() => {
		clearTimeout(timeoutId);
	})) as Promise<void>;
}

export function deepFreeze<T>(obj: T): Readonly<T> {
	if (obj === null || typeof obj !== "object") {
		return obj;
	}

	Object.keys(obj).forEach(key => {
		deepFreeze((obj as Record<string, unknown>)[key]);
	});

	return Object.freeze(obj);
}

export function freezeCopy(value: unknown): unknown {
	if (Array.isArray(value)) return Object.freeze(value.map(freezeCopy));
	if (!isPlainObject(value)) return value;

	return Object.freeze(
		Object.fromEntries(
			Object.entries(value).map(([k, v]) => [k, freezeCopy(v)]),
		),
	);
}

export function isPlainObject(
	value: unknown,
): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

export function trycatch<T, U>(
	tryFn: () => T,
	catchFn: (err: unknown) => U = err => err as U,
): T | U {
	try {
		return tryFn();
	} catch (error) {
		return catchFn(error);
	}
}

export async function wait(ms: number): Promise<void> {
	return new Promise(res => setTimeout(res, ms));
}

export const lower = (s: string): string => s.toLowerCase();

export const mod = (a: number, n: number): number => ((a % n) + n) % n;

export function pad(n: number, len = 2): string {
	const s = String(Math.abs(n)).padStart(len, "0");
	return n < 0 ? "-" + s : s;
}
export const escapeRegExp = (s: string): string =>
	s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ignoreCurrentFile needed for uses like in event bus
export function getCaller(ignoreCurrentFile: boolean = false): string {
	// the first item is this function, so we ignore it
	// the second item is the caller of getCaller()
	const [_, origin, ...callSites] = getCallSites();
	const callSite = ignoreCurrentFile
		? callSites.find(s => s.scriptId !== origin?.scriptId)
		: callSites[0];
	if (!callSite) return "unknown";

	return callSite.scriptName + ":" + callSite.lineNumber;
}
