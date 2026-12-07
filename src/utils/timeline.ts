/**
 * Pure date rules shared by the build and the browser runtime
 * (src/scripts/temporal.ts): the same function decides at build time and
 * again against the visitor's day, so the two cannot drift apart. No imports,
 * so the browser bundle stays small.
 */

/** Start day and, for a multi-day event, last day (YYYY-MM-DD). */
export interface Span {
  date: string;
  endDate?: string;
  /** Called off: shown in place, never the highlighted "next event". */
  cancelled?: boolean;
}

/** Over the day after its last day. */
function isOver(s: Span, today: string): boolean {
  return (s.endDate || s.date) < today;
}

/**
 * Pick the items around the next upcoming (or in-progress) ones, from a list
 * sorted by date ascending:
 *   - 2 above (further future, farthest first)
 *   - the highlighted "next" or "today" items: every item starting the same
 *     day as the first upcoming one, so two events on one day share it
 *   - 2 below (recent past, most recent first)
 * Falls back to the other side when one side is short. The pivot compares
 * against the last day, so a multi-day event stays highlighted for its run;
 * an item already over goes below the pivot even when it started after it,
 * and an item called off is never the pivot nor highlighted.
 */
export function timelineWindow<T>(
  items: T[],
  today: string,
  span: (item: T) => Span,
): { entries: T[]; highlightIndex: number; highlightIndices: number[] } {
  if (items.length === 0) return { entries: [], highlightIndex: -1, highlightIndices: [] };

  // Items over first, then the ones still to come or under way, each part in
  // start order: an ended item never lands above the pivot.
  const over = items.filter((it) => isOver(span(it), today));
  const open = items.filter((it) => !isOver(span(it), today));
  if (open.length === 0) {
    // No upcoming: the 5 most recent past, newest at top, no highlight.
    return { entries: over.slice(-5).reverse(), highlightIndex: -1, highlightIndices: [] };
  }
  const ordered = [...over, ...open];
  // The first upcoming item not called off; when every one is, the first
  // upcoming one, without highlight.
  const firstLive = open.findIndex((it) => !span(it).cancelled);
  const pivot = over.length + Math.max(firstLive, 0);
  // The pivot and the items after it starting the same day.
  let groupEnd = pivot + 1;
  while (groupEnd < ordered.length && span(ordered[groupEnd]).date === span(ordered[pivot]).date) groupEnd++;
  const group = ordered.slice(pivot, groupEnd);

  const idealAbove = 2;
  const idealBelow = 2;
  let above = ordered.slice(groupEnd, groupEnd + idealAbove);
  let below = ordered.slice(Math.max(0, pivot - idealBelow), pivot);
  const aboveShort = idealAbove - above.length;
  const belowShort = idealBelow - below.length;
  if (aboveShort > 0) below = ordered.slice(Math.max(0, pivot - idealBelow - aboveShort), pivot);
  if (belowShort > 0) above = ordered.slice(groupEnd, groupEnd + idealAbove + belowShort);

  const shownGroup = group.slice().reverse();
  const highlightIndices =
    firstLive === -1 ? [] : shownGroup.flatMap((it, i) => (span(it).cancelled ? [] : [above.length + i]));
  return {
    entries: [...above.slice().reverse(), ...shownGroup, ...below.slice().reverse()],
    highlightIndex: highlightIndices[0] ?? -1,
    highlightIndices,
  };
}

/**
 * Index of the first item already over, in a list sorted newest first;
 * -1 when none is. An item is over the day after its last day.
 */
export function firstPastIndex<T>(items: T[], today: string, span: (item: T) => Span): number {
  return items.findIndex((it) => isOver(span(it), today));
}

/**
 * The "next event" of a list sorted newest first: the earliest item not over
 * yet and not called off (the lowest such one in the list); -1 when there is
 * none. An item still under way counts even below one that already ended.
 */
export function nextEventIndex<T>(items: T[], today: string, span: (item: T) => Span): number {
  for (let i = items.length - 1; i >= 0; i--) {
    const s = span(items[i]);
    if (!isOver(s, today) && !s.cancelled) return i;
  }
  return -1;
}

/**
 * Every "next event" of a list sorted newest first: the item nextEventIndex
 * picks and every other one starting that same day, not over and not called
 * off, so two events on one day are both highlighted. Empty when none is left.
 */
export function nextEventIndices<T>(items: T[], today: string, span: (item: T) => Span): number[] {
  const idx = nextEventIndex(items, today, span);
  if (idx === -1) return [];
  const day = span(items[idx]).date;
  return items.flatMap((it, i) => {
    const s = span(it);
    return s.date === day && !s.cancelled && !isOver(s, today) ? [i] : [];
  });
}

/**
 * Which price column is active: early through its deadline day, then
 * regular, none once the event's last day is over.
 */
export function priceColumns(
  today: string,
  lastEventDay: string,
  earlyDeadline?: string,
): { earlyActive: boolean; regularActive: boolean } {
  const finished = today > lastEventDay;
  const earlyActive = !finished && (!earlyDeadline || today <= earlyDeadline);
  return { earlyActive, regularActive: !finished && !earlyActive };
}
