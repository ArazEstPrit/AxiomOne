import type { PlainDate, PlainDateTime } from "./types.ts";

export function now(): PlainDateTime {
	return Temporal.Now.plainDateTimeISO();
}

export function nowMs(): number {
	return Temporal.Now.instant().epochMilliseconds;
}

export function today(): PlainDate {
	return now().toPlainDate();
}
