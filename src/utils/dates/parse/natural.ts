import {
	daysBetween,
	endOf,
	nextWeekday,
	prevWeekday,
	startOf,
} from "../arithmetic.ts";
import { now } from "../clock.ts";
import { nextPeriod, period } from "../periods.ts";
import type {
	CompiledRule,
	NaturalMatch,
	NaturalOptions,
	NaturalResult,
	NaturalRule,
	ParseContext,
} from "./types.ts";
import type {
	DateUnit,
	PlainDate,
	PlainDateTime,
	PlainTime,
} from "../types.ts";
import {
	cmpDate,
	cmpDateTime,
	cmpTime,
	MIDNIGHT,
	safeDate,
	WEEKEND_FIRST,
	WEEKEND_LAST,
} from "../utils.ts";
import {
	durationUnitOf,
	durationUnitSource,
	tryParseDuration,
} from "./duration.ts";
import { parseMonthWord, parseTimeLoose, parseWeekday } from "./parse.ts";

// This is some black magic
// TODO simplify ts or at least organise it more understandably

const WD =
	"(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)";
const WD_FULL = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)";
const MON =
	"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const NUM =
	"(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const ORD = "\\d{1,2}(?:st|nd|rd|th)?";
const SEP = "(?:-|–|—|to|through|until|till)";
const TIME =
	"(?:\\d{1,2}(?::\\d{2}){1,2}\\s*(?:[ap]m|[ap]\\.m\\.)?|\\d{1,2}\\s*(?:[ap]m|[ap]\\.m\\.)|noon|midnight)";
const TIME_AT = `(?:${TIME}|\\d{1,2})`;

const DATE_UNIT = durationUnitSource(["days", "weeks", "months", "years"], {
	allowSingleLetter: false,
});
const CLOCK_UNIT = durationUnitSource(["hours", "minutes", "seconds"], {
	allowSingleLetter: false,
});
const ANY_UNIT = durationUnitSource();

const NUMBERS: Record<string, number> = {
	a: 1,
	an: 1,
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5,
	six: 6,
	seven: 7,
	eight: 8,
	nine: 9,
	ten: 10,
	eleven: 11,
	twelve: 12,
};
const num = (s: string): number => (/^\d+$/.test(s) ? Number(s) : NUMBERS[s]!);

/**
 * In strict mode a bare weekday abbreviation is rejected, so "sun" or "mon" in
 * input is not a date, it needs a qualifier ("next mon") or the full name ("monday").
 */
function dateSrc(strict: boolean): string {
	const wd = strict
		? `(?:(?:next|last|this|coming|on)\\s+${WD}|${WD_FULL})`
		: `(?:(?:next|last|this|coming|on)\\s+)?${WD}`;
	return (
		"(?:" +
		[
			"\\d{4}-\\d{2}-\\d{2}",
			`${MON}\\.?\\s+${ORD}(?:,?\\s+\\d{4})?`,
			`${ORD}\\s+(?:of\\s+)?${MON}\\.?(?:,?\\s+\\d{4})?`,
			"(?:end|start|beginning)\\s+of\\s+(?:the\\s+)?(?:week|month|quarter|year)",
			"(?:eod|eow|eom|eoq|eoy|sow|som|soq|soy)",
			`in\\s+${NUM}\\s*${DATE_UNIT}`,
			`${NUM}\\s*${DATE_UNIT}\\s+(?:ago|from\\s+now|later|before\\s+now)`,
			"(?:today|tomorrow|tmrw|tmr|yesterday)",
			wd,
		]
			.map(s => `(?:${s})`)
			.join("|") +
		")"
	);
}

const IN_RE = new RegExp(`^in (${NUM}) ?(${DATE_UNIT})$`);
const OFFSET_RE = new RegExp(
	`^(${NUM}) ?(${DATE_UNIT}) (ago|before now|from now|later)$`,
);

const shiftBy = (d: PlainDate, unitWord: string, n: number): PlainDate =>
	d.add({ [durationUnitOf(unitWord)!]: n });

function monthDay(
	month: number,
	day: number,
	year: number | undefined,
	ctx: ParseContext,
): PlainDate | null {
	if (year !== undefined) return safeDate(year, month, day);
	const ref = ctx.ref.toPlainDate();
	const cands = [ref.year - 1, ref.year, ref.year + 1]
		.map(y => safeDate(y, month, day))
		.filter((d): d is PlainDate => !!d);
	if (!cands.length) return null;
	const gap = (d: PlainDate): number => Math.abs(daysBetween(ref, d));
	if (ctx.prefer === "future")
		return cands.find(d => cmpDate(d, ref) >= 0) ?? null;
	if (ctx.prefer === "past")
		return [...cands].reverse().find(d => cmpDate(d, ref) <= 0) ?? null;
	return cands.reduce((a, b) => (gap(b) < gap(a) ? b : a));
}

function resolveDate(phrase: string, ctx: ParseContext): PlainDate | null {
	const s = phrase.toLowerCase().replace(/\s+/g, " ").trim();
	const t = ctx.ref.toPlainDate();
	let m: RegExpExecArray | null;
	if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
		const [y, mo, d] = s.split("-").map(Number);
		return safeDate(y!, mo!, d!);
	}
	if (s === "today" || s === "eod") return t;
	if (s === "tomorrow" || s === "tmrw" || s === "tmr")
		return t.add({ days: 1 });
	if (s === "yesterday") return t.subtract({ days: 1 });

	m = /^(?:(next|last|this|coming|on) )?(\S+)$/.exec(s);
	const wd = m && parseWeekday(m[2]);
	if (m && wd) {
		switch (m[1]) {
			case "next":
			case "coming":
				return nextWeekday(t, wd);
			case "last":
				return prevWeekday(t, wd);
			case "this":
				return startOf(t, "week").add({ days: wd - 1 });
			default: {
				const f = nextWeekday(t, wd, { inclusive: true }),
					p = prevWeekday(t, wd, { inclusive: true });
				const df = daysBetween(t, f),
					dp = daysBetween(p, t);
				return ctx.prefer === "future"
					? f
					: ctx.prefer === "past"
						? p
						: df <= dp
							? f
							: p;
			}
		}
	}
	if (
		(m =
			/^(end|start|beginning) of (?:the )?(week|month|quarter|year)$/.exec(
				s,
			))
	)
		return m[1] === "end"
			? endOf(t, m[2] as DateUnit)
			: startOf(t, m[2] as DateUnit);
	if ((m = /^(eow|eom|eoq|eoy|sow|som|soq|soy)$/.exec(s))) {
		const unit = (
			{ w: "week", m: "month", q: "quarter", y: "year" } as const
		)[m[1]![2] as "w"];
		return m[1]![0] === "e" ? endOf(t, unit) : startOf(t, unit);
	}
	if ((m = IN_RE.exec(s))) return shiftBy(t, m[2]!, num(m[1]!));
	if ((m = OFFSET_RE.exec(s)))
		return shiftBy(
			t,
			m[2]!,
			/^(?:ago|before)/.test(m[3]!) ? -num(m[1]!) : num(m[1]!),
		);
	if (
		(m = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/.exec(s))
	) {
		const mo = parseMonthWord(m[1]!);
		return mo
			? monthDay(mo, Number(m[2]), m[3] ? Number(m[3]) : undefined, ctx)
			: null;
	}
	if (
		(m =
			/^(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)\.?(?:,? (\d{4}))?$/.exec(
				s,
			))
	) {
		const mo = parseMonthWord(m[2]!);
		return mo
			? monthDay(mo, Number(m[1]), m[3] ? Number(m[3]) : undefined, ctx)
			: null;
	}
	return null;
}

const at = (d: PlainDate, t: PlainTime | null): PlainDateTime =>
	d.toPlainDateTime(t ?? MIDNIGHT);

/**
 * "2-4pm": a start without am/pm inherits the end's, flipping when that would
 * put the start after the end ("9-5pm" is 9am-5pm, "2-4pm" is 2pm-4pm)
 * A bare hour with no am/pm anywhere ("5-7") is not accepted // TODO maybe infer?
 */
function rangeTimes(a: string, b: string): [PlainTime, PlainTime] | null {
	const bs = b.trim(),
		as = a.trim();
	const t2 = parseTimeLoose(bs);
	let t1 = parseTimeLoose(as);
	if (!t1 || !t2) return null;
	const bMer = /([ap])\.?m\.?$/i.exec(bs)?.[1]?.toLowerCase();
	const aHasMer = /(?:[ap]\.?m\.?|noon|midnight)$/i.test(as);
	if (!aHasMer) {
		if (!bMer) {
			if (/^\d{1,2}$/.test(as)) return null;
		} else if (t1.hour >= 1 && t1.hour <= 12) {
			const same = parseTimeLoose(`${as} ${bMer}m`)!;
			t1 =
				cmpTime(same, t2) <= 0
					? same
					: (parseTimeLoose(`${as} ${bMer === "a" ? "p" : "a"}m`) ??
						same);
		}
	}
	return [t1, t2];
}

function buildRules(strict: boolean): CompiledRule[] {
	const D = dateSrc(strict);
	const list: CompiledRule[] = [];
	const add = (
		id: string,
		src: string,
		resolve: NaturalRule["resolve"],
		scan = true,
	): void => {
		list.push({
			id,
			scan,
			resolve,
			pattern: new RegExp(src, "i"),
			anchored: new RegExp(`^(?:${src})$`, "i"),
			global: new RegExp(`(?:${src})`, "gi"),
		});
	};

	add(
		"range-month-shorthand",
		`(${MON})\\.?\\s+(${ORD})\\s*${SEP}\\s*(${ORD})(?!\\d|:|\\s*[ap]\\.?m)(?:,?\\s+(\\d{4}))?`,
		(m, ctx) => {
			const mo = parseMonthWord(m[1]!);
			if (!mo) return null;
			const a = monthDay(
				mo,
				parseInt(m[2]!, 10),
				m[4] ? Number(m[4]) : undefined,
				ctx,
			);
			const b = a && safeDate(a.year, mo, parseInt(m[3]!, 10));
			return a && b && cmpDate(b, a) >= 0
				? { kind: "range", value: { start: a, end: b } }
				: null;
		},
	);

	add(
		"range-same-day-times",
		`(${D})\\s+(?:at\\s+|from\\s+)?(${TIME_AT})\\s*${SEP}\\s*(${TIME})`,
		(m, ctx) => {
			const d = resolveDate(m[1]!, ctx);
			const times = rangeTimes(m[2]!, m[3]!);
			if (!d || !times) return null;
			const [t1, t2] = times;
			const end = cmpTime(t2, t1) <= 0 ? d.add({ days: 1 }) : d;
			return {
				kind: "range",
				value: { start: at(d, t1), end: at(end, t2) },
			};
		},
	);

	add(
		"range",
		`(${D})(?:\\s+(?:at\\s+)?(${TIME}))?\\s*${SEP}\\s*(${D})(?:\\s+(?:at\\s+)?(${TIME}))?`,
		(m, ctx) => {
			const a = resolveDate(m[1]!, ctx),
				b = resolveDate(m[3]!, ctx);
			if (!a || !b) return null;
			const t1 = parseTimeLoose(m[2]),
				t2 = parseTimeLoose(m[4]);
			if (t1 || t2) {
				const s = at(a, t1);
				const e = t2 ? at(b, t2) : at(b.add({ days: 1 }), null);
				return cmpDateTime(e, s) < 0
					? null
					: { kind: "range", value: { start: s, end: e } };
			}
			return cmpDate(b, a) < 0
				? null
				: { kind: "range", value: { start: a, end: b } };
		},
	);

	add("weekend", "(?:(this|next|last|coming)\\s+)?weekends?", (m, ctx) => {
		let ws = startOf(ctx.ref.toPlainDate(), "week");
		const which = m[1]?.toLowerCase();
		if (which === "next") ws = ws.add({ weeks: 1 });
		else if (which === "last") ws = ws.subtract({ weeks: 1 });
		return {
			kind: "range",
			value: {
				start: ws.add({ days: WEEKEND_FIRST - 1 }),
				end: ws.add({ days: WEEKEND_LAST - 1 }),
			},
		};
	});

	add("period", "(this|next|last)\\s+(week|month|quarter|year)", (m, ctx) => {
		const p = period(m[2]!.toLowerCase() as DateUnit, ctx.ref);
		const w = m[1]!.toLowerCase();
		const q = w === "this" ? p : nextPeriod(p, w === "next" ? 1 : -1);
		return { kind: "range", value: { start: q.start, end: q.end } };
	});

	add(
		"relative-datetime",
		`(?:in\\s+(${NUM})\\s*(${CLOCK_UNIT})|(${NUM})\\s*(${CLOCK_UNIT})\\s+(ago|from\\s+now|later|before\\s+now))`,
		(m, ctx) => {
			const n = num((m[1] ?? m[3]!).toLowerCase());
			const unit = durationUnitOf((m[2] ?? m[4]!).toLowerCase())!;
			const sign = m[5] && /^(?:ago|before)/i.test(m[5]) ? -1 : 1;
			return {
				kind: "datetime",
				value: ctx.ref.add({ [unit]: sign * n }),
			};
		},
	);

	add(
		"datetime",
		`(?:(${D})(?:\\s*(?:,|at|@)\\s*(${TIME_AT})|\\s+(${TIME}))?|(?:(?:at|@)\\s*)?(${TIME})|(?:at|@)\\s*(\\d{1,2})|(${TIME_AT})\\s*on\\s*(${D}))`,
		(m, ctx) => {
			if (m[1]) {
				const d = resolveDate(m[1], ctx);
				if (!d) return null;
				const t = parseTimeLoose(m[2] ?? m[3]);
				if ((m[2] ?? m[3]) && !t) return null;
				return t
					? { kind: "datetime", value: at(d, t) }
					: { kind: "date", value: d };
			}
			const t = parseTimeLoose(m[4] ?? m[5]);
			if (m[6] && m[7]) {
				const d = resolveDate(m[7], ctx);
				if (!d) return null;
				const t = parseTimeLoose(m[6]);
				return { kind: "datetime", value: at(d, t) };
			}
			return t ? { kind: "time", value: t } : null;
		},
	);

	add(
		"duration",
		`(?:(?:\\d+(?:\\.\\d+)?|an?)\\s*${ANY_UNIT}(?![a-z])\\s*(?:,|and)?\\s*)+`,
		m => {
			const d = tryParseDuration(m[0].replace(/,/g, " "));
			return d ? { kind: "duration", value: d } : null;
		},
		false,
	);

	return list;
}

const cache: { loose?: CompiledRule[]; strict?: CompiledRule[] } = {};
const rulesFor = (strict: boolean): CompiledRule[] =>
	(cache[strict ? "strict" : "loose"] ??= buildRules(strict));

const context = (opts?: NaturalOptions): ParseContext => ({
	ref: opts?.ref ?? now(),
	prefer: opts?.prefer ?? "future",
});

export function parseNatural(
	text: string,
	opts?: NaturalOptions,
): NaturalResult | null {
	const s = text
		.trim()
		.toLowerCase()
		.replace(/\s+/g, " ")
		.replace(/[.!?,;]+$/, "");
	if (!s) return null;
	const ctx = context(opts);
	for (const rule of rulesFor(false)) {
		const m = rule.anchored.exec(s);
		if (!m) continue;
		const r = rule.resolve(m, ctx);
		if (r) return r;
	}
	return null;
}

export function findNaturalDates(
	text: string,
	opts?: NaturalOptions,
): NaturalMatch[] {
	const ctx = context(opts);
	const found: Array<NaturalMatch> = [];
	for (const rule of rulesFor(true)) {
		if (!rule.scan) continue;
		const re = rule.global;
		re.lastIndex = 0;
		for (let m = re.exec(text); m; m = re.exec(text)) {
			if (m[0] === "") {
				re.lastIndex++;
				continue;
			}
			const before = text[m.index - 1],
				after = text[m.index + m[0].length];
			if ((before && /\w/.test(before)) || (after && /\w/.test(after))) {
				re.lastIndex = m.index + 1;
				continue;
			}
			const result = rule.resolve(m, ctx);
			if (result)
				found.push({
					result,
					start: m.index,
					end: m.index + m[0].length,
					text: m[0],
				});
		}
	}
	found.sort(
		(a, b) => a.start - b.start || b.end - b.start - (a.end - a.start),
	);
	const out: NaturalMatch[] = [];
	let cursor = 0;
	for (const f of found) {
		if (f.start < cursor) continue;
		out.push({
			result: f.result,
			start: f.start,
			end: f.end,
			text: f.text,
		});
		cursor = f.end;
	}
	return out;
}
