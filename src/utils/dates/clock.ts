import type { PlainDate, PlainDateTime } from "./types.ts";
import { toMs } from "./utils.ts";

export function now(): PlainDateTime {
	return Temporal.Now.plainDateTimeISO();
}

export function nowMs(): number {
	return toMs(now());
}

export function today(): PlainDate {
	return now().toPlainDate();
}
