import { describe, it, expect } from 'vitest';
import {
  firstPastIndex,
  nextEventIndex,
  nextEventIndices,
  priceColumns,
  timelineWindow,
} from '../../src/utils/timeline';

const span = (s: { date: string; endDate?: string }) => s;
const day = (date: string, endDate?: string) => ({ date, endDate });
const off = (date: string, endDate?: string) => ({ date, endDate, cancelled: true });

describe('timeline: timelineWindow', () => {
  it('centres five items on the next event, future above and past below', () => {
    const items = ['01', '02', '03', '04', '05', '06', '07'].map((d) => day(`2026-05-${d}`));
    const w = timelineWindow(items, '2026-05-04', span);
    expect(w.entries.map((e) => e.date.slice(-2))).toEqual(['06', '05', '04', '03', '02']);
    expect(w.highlightIndex).toBe(2);
  });

  it('keeps a multi-day event as the pivot until its last day', () => {
    const items = [day('2026-02-20'), day('2026-02-27', '2026-03-01'), day('2026-04-01')];
    expect(timelineWindow(items, '2026-02-28', span).entries[1].date).toBe('2026-02-27');
  });

  it('highlights every event starting the next event day', () => {
    const items = [
      day('2026-10-24'),
      day('2026-11-01'),
      day('2026-11-01'),
      day('2026-11-07'),
      day('2026-11-14'),
      day('2026-11-21'),
    ];
    const w = timelineWindow(items, '2026-10-26', span);
    expect(w.highlightIndices.map((i) => w.entries[i].date)).toEqual(['2026-11-01', '2026-11-01']);
    expect(w.entries.map((e) => e.date.slice(-5))).toEqual(['11-21', '11-14', '11-07', '11-01', '11-01', '10-24']);
  });

  it('never highlights an item called off: the next live one is the pivot', () => {
    const items = [day('2026-11-01'), off('2026-11-15'), day('2026-11-22'), day('2026-11-29')];
    const w = timelineWindow(items, '2026-11-10', span);
    expect(w.highlightIndices.map((i) => w.entries[i].date)).toEqual(['2026-11-22']);
    expect(w.entries[w.highlightIndex].date).toBe('2026-11-22');
    // The cancelled one keeps its chronological place, below the pivot.
    expect(w.entries.map((e) => e.date.slice(-5))).toEqual(['11-29', '11-22', '11-15', '11-01']);
  });

  it('keeps the same-day live items highlighted next to a cancelled one', () => {
    const items = [day('2026-11-01'), off('2026-11-15'), day('2026-11-15')];
    const w = timelineWindow(items, '2026-11-10', span);
    expect(w.highlightIndices).toHaveLength(1);
    expect(w.entries[w.highlightIndex]).toEqual(day('2026-11-15'));
  });

  it('highlights nothing when every upcoming item is called off', () => {
    const items = [day('2026-11-01'), off('2026-11-15')];
    const w = timelineWindow(items, '2026-11-10', span);
    expect(w.highlightIndex).toBe(-1);
    expect(w.highlightIndices).toEqual([]);
    expect(w.entries.map((e) => e.date)).toEqual(['2026-11-15', '2026-11-01']);
  });

  it('never puts an item already over above the pivot', () => {
    // A weekend running 29-31 and a one-day event on the 30th: on the 31st
    // the weekend is under way, the one-day event is over.
    const items = [day('2026-10-20'), day('2026-10-29', '2026-10-31'), day('2026-10-30'), day('2026-11-07')];
    const w = timelineWindow(items, '2026-10-31', span);
    expect(w.entries[w.highlightIndex].date).toBe('2026-10-29');
    expect(w.entries.map((e) => e.date.slice(-5))).toEqual(['11-07', '10-29', '10-30', '10-20']);
  });

  it('shows the latest five without highlight when everything is past', () => {
    const items = ['01', '02', '03', '04', '05', '06'].map((d) => day(`2026-01-${d}`));
    const w = timelineWindow(items, '2026-12-01', span);
    expect(w.highlightIndex).toBe(-1);
    expect(w.entries[0].date).toBe('2026-01-06');
    expect(w.entries).toHaveLength(5);
  });
});

describe('timeline: past split and next event', () => {
  // newest first, like the community list
  const items = [day('2026-06-01'), day('2026-05-01', '2026-05-03'), day('2026-04-01')];

  it('counts an event as past only after its last day', () => {
    expect(firstPastIndex(items, '2026-05-02', span)).toBe(2);
    expect(firstPastIndex(items, '2026-05-04', span)).toBe(1);
  });

  it('picks the last future item as the next event', () => {
    expect(nextEventIndex(items, '2026-05-02', span)).toBe(1);
    expect(nextEventIndex(items, '2026-01-01', span)).toBe(2);
    expect(nextEventIndex(items, '2026-12-01', span)).toBe(-1);
  });

  it('skips items called off and keeps an event under way below one already over', () => {
    const list = [day('2026-12-01'), off('2026-11-15'), day('2026-11-01')];
    expect(nextEventIndex(list, '2026-11-10', span)).toBe(0);
    expect(nextEventIndices([off('2026-11-15')], '2026-11-10', span)).toEqual([]);
    // newest first: the one-day event of the 30th (over) sits above the weekend 29-31.
    const weekend = [day('2026-10-30'), day('2026-10-29', '2026-10-31')];
    expect(firstPastIndex(weekend, '2026-10-31', span)).toBe(0);
    expect(nextEventIndices(weekend, '2026-10-31', span)).toEqual([1]);
  });

  it('highlights every next event starting the same day', () => {
    const sameDay = [day('2026-11-07'), day('2026-11-01'), day('2026-11-01'), day('2026-10-24')];
    expect(nextEventIndices(sameDay, '2026-10-26', span)).toEqual([1, 2]);
    expect(nextEventIndices(items, '2026-05-02', span)).toEqual([1]);
    expect(nextEventIndices(items, '2026-12-01', span)).toEqual([]);
  });
});

describe('timeline: priceColumns', () => {
  it('keeps the early price through its deadline day, then regular, then none', () => {
    expect(priceColumns('2026-04-10', '2026-05-01', '2026-04-10')).toEqual({ earlyActive: true, regularActive: false });
    expect(priceColumns('2026-04-11', '2026-05-01', '2026-04-10')).toEqual({ earlyActive: false, regularActive: true });
    expect(priceColumns('2026-05-01', '2026-05-01', '2026-04-10')).toEqual({ earlyActive: false, regularActive: true });
    expect(priceColumns('2026-05-02', '2026-05-01')).toEqual({ earlyActive: false, regularActive: false });
  });
});
