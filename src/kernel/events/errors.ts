import type { EventName } from "./types.ts";

export class EventBusError extends Error {}

export class WaitForTimeoutError extends EventBusError {
	constructor() {
		super("Event did not emit before timeout!");
	}
}

export class EventListenerError extends EventBusError {
	public id: string;
	public emissionId: string;
	public eventName: EventName;

	constructor(
		id: string,
		emissionId: string,
		eventName: EventName,
		cause: unknown,
	) {
		super(
			`Event Listener "${id}" threw with the following error: ${cause}`,
			{ cause },
		);
		this.id = id;
		this.emissionId = emissionId;
		this.eventName = eventName;
		this.name = new.target.name;
	}
}

export class EventListenerTimeoutError extends EventListenerError {
	constructor(listenerId: string, emissionId: string, eventName: EventName) {
		super(listenerId, emissionId, eventName, "Listener timeout exceeded");
	}
}

export class EventEmissionRecursionError extends EventListenerError {
	constructor(listenerId: string, emissionId: string, eventName: EventName) {
		super(
			listenerId,
			emissionId,
			eventName,
			`Event "${eventName}" has hit the recursion limit.`,
		);
	}
}
