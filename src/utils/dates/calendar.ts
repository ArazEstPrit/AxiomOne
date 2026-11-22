import { daysBetween, isWeekend, startOf } from "./arithmetic.ts";
import { today } from "./clock.ts";
import { isPeriod, parentPeriod, period } from "./periods.ts";
import { contains } from "./ranges.ts";
import type { CalendarGridCell, DateInput, Period } from "./types.ts";

export function monthGrid(
	month: Period | DateInput,
	opts?: { minWeeks?: 4 | 5 | 6 },
): { month: Period; weeks: CalendarGridCell[][] } {
	const p = isPeriod(month)
		? month.unit === "month"
			? month
			: (parentPeriod(month, "month") ?? period("month", month.start))
		: period("month", month);
	const t = today();
	const first = startOf(p.start, "week");
	const last = startOf(p.end, "week").add({ days: 6 });
	const natural = (daysBetween(first, last) + 1) / 7;
	const count = Math.max(natural, opts?.minWeeks ?? 0);
	const weeks: CalendarGridCell[][] = [];
	let cur = first;
	for (let w = 0; w < count; w++) {
		const row: CalendarGridCell[] = [];
		for (let i = 0; i < 7; i++, cur = cur.add({ days: 1 })) {
			row.push({
				date: cur,
				isToday: cur.equals(t),
				isWeekend: isWeekend(cur),
				inMonth: contains(p, cur),
			});
		}
		weeks.push(row);
	}
	return { month: p, weeks };
}
