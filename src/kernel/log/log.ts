import { randomUUID } from "crypto";
import type { LogEntry, LogId, LogMap, LogSink } from "./types.ts";
import { currentScope } from "#kernel/scope";
import { nowMs } from "#utils/dates";
import { getCaller } from "#utils";

const sinks = [] as LogSink[];
let seq = 0;
const nextSeq = () => seq++;

export function log<T extends LogId>(
	id: T,
	severity: number,
	message: string,
	data: LogMap[T],
): void;
export function log(
	severity: number,
	message: string,
	data?: LogMap["base"],
): void;
export function log(
	idOrSeverity: LogId | number,
	severityOrMessage: number | string,
	messageOrData?: string | unknown,
	d?: unknown,
) {
	const [logId, severity, message, data] = (
		typeof idOrSeverity == "number"
			? ["base", idOrSeverity, severityOrMessage, messageOrData]
			: [idOrSeverity, severityOrMessage, messageOrData, d]
	)! as [LogId, number, string, unknown];

	emit({
		id: randomUUID(),
		severity,
		message,
		scopeId: currentScope()?.id || null,
		timestamp: nowMs(),
		seq: nextSeq(),
		source: getCaller(),
		logId,
		data,
	} as LogEntry);
}

export function sink(fn: LogSink) {
	sinks.push(fn);
}

function emit(log: LogEntry) {
	for (const fn of sinks) fn(log);
}
