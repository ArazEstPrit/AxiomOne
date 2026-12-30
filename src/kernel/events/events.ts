import { randomUUID } from "crypto";
import {
	EventEmissionRecursionError,
	EventListenerError,
	EventListenerTimeoutError,
	WaitForTimeoutError,
} from "./errors.ts";
import type {
	EmissionOrigin,
	EventListenerBuilder,
	EventEmission,
	EventHandler,
	EventKey,
	EventListener,
	EventListenerOptions,
	EventName,
	EventPayload,
	EventSubscription,
	EventWildcard,
	EventWithoutPayload,
	PossibleKeys,
	ResolveWildcard,
	StaticEventEmission,
} from "./types.ts";
import { arrMax, getCaller, runWithTimeout } from "#utils";
import { currentScopeOf, scopeStackOf, run } from "#kernel/scope";
import { nowMs } from "#utils/dates";
import { assertTestGlobal } from "#utils/test";
import { log } from "#kernel/log";

declare module "#kernel/scope" {
	export interface ScopeKindMap {
		event: { event: EventEmission };
		"event-listener": { listenerId: string };
	}
}

export const RECURSION_LIMIT = 2;
export const LISTENER_TIMEOUT = 5000;

const listenerMap = new Map<string, EventListener>();
const wildcardIndex = new Map<EventWildcard, Set<EventName>>([
	// This entry effectively functions as a set of all known events, which is
	// why it should be added manually on initialisation.
	["*", new Set()],
]);

// Though mapping events to their parent emissions alone, and recursively
// building the stack would be more space efficient, it would not work if the
// same event is present multiple times in a single stack, and would result in
// an infinite loop. (TODO: find a better way)
const lastEmissionStackMap = new Map<EventName, EventEmission[]>();

export function listen<T extends EventKey>(
	eventKey: T,
	handler: EventHandler<T>,
	options?: EventListenerOptions<T>,
): EventSubscription;
export function listen<T extends EventKey>(
	eventKey: T,
): EventListenerBuilder<T>;
export function listen(
	eventKey: EventKey,
	handler?: EventHandler<EventKey>,
	options: EventListenerOptions<EventKey> = {},
): EventSubscription | EventListenerBuilder {
	if (!handler) return build(eventKey);

	const id = randomUUID();
	const listener: EventListener = {
		key: eventKey,
		handler,
		id,
		options,
		source: getCaller(true),
	};

	listenerMap.set(id, listener);

	updateWildcardIndex(eventKey);

	if (options.sticky) {
		const lastEmission = getLast(eventKey);
		if (lastEmission)
			// Sticky listeners are not awaited
			runListener(listener, lastEmission, true);
	}

	emit("event-bus:new-listener", listener);

	return {
		id,
		isActive: () => listenerMap.has(id),
		unsubscribe: () => removeListener(id),
	};
}

// Unlike the schema builders which returns a new builder object, this mutates
// the original builder.
export function build<T extends EventKey>(
	eventKey: T,
): EventListenerBuilder<T> {
	const options = {} as EventListenerOptions<T>;

	const fluent: EventListenerBuilder<T> = {
		once: () => ((options.once = true), fluent),
		sticky: () => ((options.sticky = true), fluent),
		priority: level => ((options.priority = level), fluent),
		filter: fn => ((options.filter = fn), fluent),
		onError: fn => ((options.onError = fn), fluent),
		listen: fn => listen(eventKey, fn, options),
	};

	return fluent;
}

export const on = listen;

export function waitFor<T extends EventKey>(
	eventKey: T,
	options?: Pick<EventListenerOptions<T>, "sticky" | "filter"> & {
		timeout?: number;
	},
): Promise<EventEmission<ResolveWildcard<T>>> {
	return new Promise((res, rej) => {
		let timeout: NodeJS.Timeout;
		const listener = listen(
			eventKey,
			e => {
				clearTimeout(timeout);
				res(e);
			},
			{
				once: true,
				filter: options?.filter,
				sticky: options?.sticky,
			},
		);

		if (options?.timeout)
			timeout = setTimeout(
				() => (listener.unsubscribe(), rej(new WaitForTimeoutError())),
				options?.timeout,
			);
	});
}

export function getLast<T extends EventKey>(
	eventKey: T,
): EventEmission<ResolveWildcard<T>> | null {
	return (
		(arrMax(
			resolveWildcard(eventKey)
				.map(e => lastEmissionStackMap.get(e))
				.filter(e => e !== undefined),
			e => e.at(-1)!.timestamp,
		)?.at(-1) as EventEmission<ResolveWildcard<T>>) || null
	);
}

export function once<T extends EventKey>(
	eventKey: T,
	handler: EventHandler<T>,
	options?: Omit<EventListenerOptions<T>, "once">,
): EventSubscription {
	return listen(eventKey, handler, { once: true, ...options });
}

export function getListener(id: string): EventListener | null {
	return listenerMap.get(id) || null;
}

export function getListeners<T extends EventKey>(
	eventKey: T,
	options?: {
		resolveWildcard?: false;
	},
): EventListener<T>[];
export function getListeners<T extends EventName>(
	eventKey: T,
	options?: {
		resolveWildcard?: true;
	},
): EventListener<PossibleKeys<T>>[];
export function getListeners<T extends EventWildcard>(
	eventKey: T,
	options?: {
		resolveWildcard?: true;
	},
): EventListener<ResolveWildcard<T>>[];
export function getListeners(
	eventKey: EventKey,
	options?: {
		/** whether the inputted key and the listeners' keys should be resolved */
		resolveWildcard?: boolean;
	},
): EventListener[] {
	updateWildcardIndex(eventKey);
	return listenerMap
		.values()
		.filter(e =>
			options?.resolveWildcard
				? resolveWildcard(eventKey).includes(e.key as EventName) ||
					resolveWildcard(e.key).includes(eventKey as EventName)
				: eventKey === e.key,
		)
		.toArray();
}

export function removeListener<T extends EventKey>(
	eventKey: T,
	handler: EventHandler<T>,
): void;
export function removeListener(id: string): void;
export function removeListener<T extends EventKey>(
	keyOrId: T | string,
	handler?: EventHandler<T>,
): void {
	const listener =
		listenerMap.get(keyOrId) ||
		listenerMap
			.values()
			.find(e => e.key === keyOrId && e.handler === handler);

	if (!listener) return;

	emit("event-bus:remove-listener", listener);

	listenerMap.delete(listener.id);
}

export const off = removeListener;

export function removeAllListeners(
	eventKey: EventKey,
	options?: {
		resolveWildcard: boolean;
	},
): void {
	updateWildcardIndex(eventKey);
	const eventNames: EventName[] =
		isWildcard(eventKey) && options?.resolveWildcard
			? resolveWildcard(eventKey)
			: [eventKey as EventName];

	eventNames.forEach(key =>
		listenerMap
			.values()
			.filter(e => e.key === key)
			.forEach(l => removeListener(l.id)),
	);
}

export async function emit<T extends EventWithoutPayload>(
	eventName: T,
	payload?: null,
): Promise<void>;
export async function emit<T extends EventName>(
	eventName: T,
	payload: EventPayload<T>,
): Promise<void>;
export async function emit<T extends EventName>(
	eventName: T,
	payload?: EventPayload<T>,
): Promise<void> {
	updateWildcardIndex(eventName);

	const eventStack = scopeStackOf("event").map(n => n.attributes.event) || [];
	const parentListenerId =
		currentScopeOf("event-listener")?.attributes.listenerId;

	const origin: EmissionOrigin = parentListenerId
		? { type: "listener", listenerId: parentListenerId }
		: { source: getCaller(), type: "direct" };

	const originatesFromSameListener = (e: StaticEventEmission) =>
		e.origin.type == "listener" &&
		origin.type == "listener" &&
		e.origin.listenerId == origin.listenerId;

	if (
		eventStack.filter(
			e => e.name === eventName && originatesFromSameListener(e),
		).length >= RECURSION_LIMIT
	) {
		emit(
			"event-bus:listener-error",
			new EventEmissionRecursionError(
				parentListenerId!,
				eventStack.at(-1)!.id,
				eventName,
			),
		);

		return Promise.resolve();
	}

	const id = randomUUID();
	const staticEmission = {
		payload: payload ?? null,
		name: eventName,
		timestamp: nowMs(),
		id,
		depth: eventStack.length,
		parentId: eventStack.at(-1)?.id || null,
		origin,
	} as StaticEventEmission;

	// In the case of a "listener-errors" listener causing, directly or
	// indirectly, another "listener-error" event, we prevent that same listener
	// from running
	const listenerErrorCauses = eventStack
		.filter(e => e.name == "event-bus:listener-error")
		.map(e => e.payload.id);

	const sameMetaEventId = (l: EventListener) =>
		!(
			(eventName.startsWith("event-bus:") &&
				l.id ===
					(payload as EventPayload<ResolveWildcard<"event-bus:*">>)
						.id) ||
			listenerErrorCauses.includes(l.id)
		);

	const listeners = listenerMap
		.values()
		.filter(l => resolveWildcard(l.key).includes(eventName))
		.toArray()
		.sort(
			(l1, l2) => (l2.options.priority || 0) - (l1.options.priority || 0),
		)
		.filter(sameMetaEventId);

	await run(
		"event",
		`Event: "${eventName}"`,
		async h => {
			for (const listener of listeners) {
				await run(
					"event-listener",
					"Listener " + listener.id,
					() => runListener(listener, h.scope.attributes.event),
					{ listenerId: listener.id },
				);

				if (h.scope.attributes.event.stopped) break;
			}
			lastEmissionStackMap.set(eventName, [
				...eventStack,
				h.scope.attributes.event,
			]);
		},
		{
			event: {
				...staticEmission,
				get parent() {
					return eventStack.at(-1);
				},
				stopped: false,
				stopPropagation() {
					this.stopped = true;
				},
			} as EventEmission,
		},
	);
}

export function getEventNames(): EventName[] {
	return wildcardIndex.get("*")!.values().toArray();
}

export function __resetState(): void {
	assertTestGlobal();

	listenerMap.clear();
	wildcardIndex.clear();
	wildcardIndex.set("*", new Set());

	lastEmissionStackMap.clear();
}

function isWildcard(key: EventKey): key is EventWildcard {
	return key.endsWith("*");
}

function resolveWildcard<T extends EventKey>(key: T): ResolveWildcard<T>[] {
	if (!isWildcard(key)) return [key as ResolveWildcard<T>];

	if (!wildcardIndex.has(key))
		wildcardIndex.set(
			key,
			new Set(
				wildcardIndex
					.get("*")!
					.entries()
					.map(e => e[0])
					.filter(n => n.startsWith(key.slice(0, -1)))
					.toArray(),
			),
		);

	return Array.from(wildcardIndex.get(key)!) as ResolveWildcard<T>[];
}

function updateWildcardIndex(name: EventKey): void {
	// If the "*" set already contains the event name, that means the
	// wildcardIndex has already been updated for that event.
	if (!isWildcard(name) && !wildcardIndex.get("*")!.has(name))
		wildcardIndex.keys().forEach(key => {
			if (name.startsWith(key.slice(0, -1)))
				wildcardIndex.get(key)!.add(name);
		});
}

async function runListener<T extends EventKey>(
	listener: EventListener<T>,
	emission: EventEmission<ResolveWildcard<T>>,
	sync?: boolean,
): Promise<void> {
	const handleError = (err: unknown) => {
		const error =
			err instanceof EventListenerError
				? err
				: new EventListenerError(
						listener.id,
						emission.id,
						emission.name,
						err,
					);

		try {
			listener.options.onError?.(error, emission);
		} catch (error) {
			log(30, "Listener `.onError()` handler threw", {
				listenerId: listener.id,
				error,
			});
		}

		emit("event-bus:listener-error", error);
	};

	try {
		if (listener.options.filter && !listener.options.filter(emission))
			return Promise.resolve();
		if (listener.options.once) removeListener(listener.id);

		if (sync) {
			const result = listener.handler(emission);
			if (result instanceof Promise) result.catch(handleError);
		} else
			await runWithTimeout(
				async () => listener.handler(emission),
				LISTENER_TIMEOUT,
				new EventListenerTimeoutError(
					listener.id,
					emission.id,
					emission.name,
				),
			).catch(handleError);
	} catch (err) {
		handleError(err);
	}
}
