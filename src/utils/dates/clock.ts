import type { PlainDate, PlainDateTime } from "./types.ts";

let source = () => Temporal.Now.plainDateTimeISO();

export function now(): PlainDateTime {
	return source();
}

export function __setNow(value: () => PlainDateTime): void {
	if (!__test?.active) throw new Error("Not in a testing environment!");
	source = value;
}

export function today(): PlainDate {
	return now().toPlainDate();
}
