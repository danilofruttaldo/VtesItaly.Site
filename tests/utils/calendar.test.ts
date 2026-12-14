import { describe, it, expect } from 'vitest';
import type { CollectionEntry } from 'astro:content';
import {
  composeFormat,
  extractCalendarEvents,
  pickTimelineWindow,
  getCommunityTimeline,
  type TimelineEntry,
} from '../../src/utils/calendar';

type BlogEntry = CollectionEntry<'blog'>;

function mkPost(id: string, data: Partial<BlogEntry['data']> & { date: Date }): BlogEntry {
  return {
    id,
    body: '',
    collection: 'blog',
    data: {
      title: data.title ?? `Post ${id}`,
      excerpt: data.excerpt ?? '',
      tags: data.tags ?? [],
      locale: data.locale ?? 'it',
      category: data.category ?? 'comunita',
      ...data,
    },
  } as unknown as BlogEntry;
}

const ENTRY = (date: string, title = date): TimelineEntry => ({
  date,
  title,
  url: `/${date}/`,
  category: 'comunita',
  tags: [],
});

describe('composeFormat', () => {
  it('returns the localized "to be defined" when format is missing', () => {
    expect(composeFormat(undefined, false, 3, 'it')).toBe('Da definire');
    expect(composeFormat('', false, 3, 'it')).toBe('Da definire');
    expect(composeFormat(undefined, false, 3, 'en')).toBe('TBD');
  });

  it('returns only the localized label, without decorations, when format === "TBD"', () => {
    expect(composeFormat('TBD', true, 4, 'it')).toBe('Da definire');
    expect(composeFormat('TBD', true, 4, 'en')).toBe('TBD');
  });

  it('marks unknown formats as Speciale (IT) / Special (EN)', () => {
    expect(composeFormat('SuperWeird', false, 3, 'it')).toBe('Speciale');
    expect(composeFormat('SuperWeird', false, 3, 'en')).toBe('Special');
  });

  it('labels storyline tournaments by format and rounds', () => {
    expect(composeFormat('Storyline', undefined, 2, 'it')).toBe('Storyline - 2 Round + Finale');
    expect(composeFormat('Storyline', undefined, 2, 'en')).toBe('Storyline - 2 Rounds + Final');
  });

  it('appends the proxies clause in IT', () => {
    expect(composeFormat('Standard', true, undefined, 'it')).toBe('Standard, Proxy Ammesse');
    expect(composeFormat('Standard', false, undefined, 'it')).toBe('Standard, No Proxy');
  });

  it('appends the proxies clause in EN', () => {
    expect(composeFormat('V5', true, undefined, 'en')).toBe('V5, Proxies Allowed');
    expect(composeFormat('V5', false, undefined, 'en')).toBe('V5, No Proxies');
  });

  it('omits the proxies clause when undefined', () => {
    expect(composeFormat('Standard', undefined, undefined, 'it')).toBe('Standard');
  });

  it('appends rounds + final in IT (singular)', () => {
    expect(composeFormat('Standard', undefined, 1, 'it')).toBe('Standard - 1 Round + Finale');
  });

  it('appends rounds + final in IT (3 rounds, IT keeps "Round" invariant)', () => {
    expect(composeFormat('Standard', undefined, 3, 'it')).toBe('Standard - 3 Round + Finale');
  });

  it('pluralises rounds in EN', () => {
    expect(composeFormat('V5', undefined, 1, 'en')).toBe('V5 - 1 Round + Final');
    expect(composeFormat('V5', undefined, 3, 'en')).toBe('V5 - 3 Rounds + Final');
  });

  it('combines proxies + rounds correctly', () => {
    expect(composeFormat('Standard', true, 4, 'it')).toBe('Standard, Proxy Ammesse - 4 Round + Finale');
    expect(composeFormat('V5', false, 4, 'en')).toBe('V5, No Proxies - 4 Rounds + Final');
  });
});

describe('pickTimelineWindow', () => {
  const TODAY = '2026-05-12';

  it('returns empty window when there are no entries', () => {
    expect(pickTimelineWindow([], TODAY)).toEqual({ entries: [], highlightIndex: -1, highlightIndices: [] });
  });

  it('balanced case: 2 above + next + 2 below, newest at top', () => {
    const entries = [
      ENTRY('2026-01-10'),
      ENTRY('2026-02-10'),
      ENTRY('2026-04-01'),
      ENTRY('2026-05-15'), // next (>= today)
      ENTRY('2026-06-01'),
      ENTRY('2026-07-01'),
      ENTRY('2026-08-01'),
    ];
    const w = pickTimelineWindow(entries, TODAY);
    expect(w.entries.map((e) => e.date)).toEqual([
      '2026-07-01',
      '2026-06-01',
      '2026-05-15', // next, highlighted
      '2026-04-01',
      '2026-02-10',
    ]);
    expect(w.highlightIndex).toBe(2);
  });

  it('pivot picks the first entry strictly on/after today', () => {
    const w = pickTimelineWindow([ENTRY(TODAY), ENTRY('2026-05-13'), ENTRY('2026-05-14')], TODAY);
    expect(w.entries[w.highlightIndex].date).toBe(TODAY);
  });

  it('no upcoming events: shows last 5 past entries newest-first, no highlight', () => {
    const entries = [
      ENTRY('2025-01-01'),
      ENTRY('2025-02-01'),
      ENTRY('2025-03-01'),
      ENTRY('2025-04-01'),
      ENTRY('2025-05-01'),
      ENTRY('2025-06-01'),
    ];
    const w = pickTimelineWindow(entries, TODAY);
    expect(w.highlightIndex).toBe(-1);
    expect(w.entries.map((e) => e.date)).toEqual([
      '2025-06-01',
      '2025-05-01',
      '2025-04-01',
      '2025-03-01',
      '2025-02-01',
    ]);
  });

  it('few past entries: borrows extra from the future side to keep 5 total', () => {
    const entries = [
      ENTRY('2026-04-01'),
      ENTRY('2026-05-15'), // next
      ENTRY('2026-06-01'),
      ENTRY('2026-07-01'),
      ENTRY('2026-08-01'),
      ENTRY('2026-09-01'),
    ];
    const w = pickTimelineWindow(entries, TODAY);
    // Only 1 past available → take 3 future-after (instead of 2) to keep total = 5.
    expect(w.entries.map((e) => e.date)).toEqual([
      '2026-08-01',
      '2026-07-01',
      '2026-06-01',
      '2026-05-15', // highlighted
      '2026-04-01',
    ]);
    expect(w.highlightIndex).toBe(3);
  });

  it('few future entries: borrows extra from the past side', () => {
    const entries = [
      ENTRY('2026-01-01'),
      ENTRY('2026-02-01'),
      ENTRY('2026-03-01'),
      ENTRY('2026-04-01'),
      ENTRY('2026-05-15'), // next, no future-after
    ];
    const w = pickTimelineWindow(entries, TODAY);
    expect(w.entries.map((e) => e.date)).toEqual([
      '2026-05-15', // highlighted at top because no future-after exists
      '2026-04-01',
      '2026-03-01',
      '2026-02-01',
      '2026-01-01',
    ]);
    expect(w.highlightIndex).toBe(0);
  });

  it('handles fewer than 5 total entries without crashing', () => {
    const entries = [ENTRY('2026-04-01'), ENTRY('2026-05-15'), ENTRY('2026-06-01')];
    const w = pickTimelineWindow(entries, TODAY);
    expect(w.entries).toHaveLength(3);
    expect(w.entries[w.highlightIndex].date).toBe('2026-05-15');
  });

  it('keeps a multi-day event highlighted while in progress (pivot uses endDate)', () => {
    const entries: TimelineEntry[] = [
      ENTRY('2026-05-01'),
      { ...ENTRY('2026-05-10'), endDate: '2026-05-14' },
      ENTRY('2026-05-20'),
    ];
    // Middle day and last day of the multi-day event: still the pivot.
    expect(pickTimelineWindow(entries, '2026-05-12').entries[1].date).toBe('2026-05-10');
    expect(pickTimelineWindow(entries, '2026-05-14').entries[1].date).toBe('2026-05-10');
  });

  it('moves the pivot on once a multi-day event has ended', () => {
    const entries: TimelineEntry[] = [
      ENTRY('2026-05-01'),
      { ...ENTRY('2026-05-10'), endDate: '2026-05-14' },
      ENTRY('2026-05-20'),
    ];
    const w = pickTimelineWindow(entries, '2026-05-15');
    expect(w.entries[w.highlightIndex].date).toBe('2026-05-20');
  });
});

describe('getCommunityTimeline', () => {
  it('emits a single card per post at post.date, regardless of how many events the post has', () => {
    const posts = [
      mkPost('multi', {
        date: new Date('2026-05-17'),
        title: 'Lega Milano',
        excerpt: 'shared excerpt',
        category: 'comunita',
        events: [
          { name: 'Night 1', date: new Date('2026-05-17'), time: '14:15' },
          { name: 'Night 2', date: new Date('2026-05-24'), time: '14:15' },
        ],
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it').filter((e) => e.url.includes('multi'));
    expect(out).toHaveLength(1);
    expect(out[0].title).toBe('Lega Milano');
    expect(out[0].date).toBe('2026-05-17');
    expect(out[0].excerpt).toBe('shared excerpt');
  });

  it('tags a post whose every tournament was cancelled, not one with a played tournament', () => {
    const posts = [
      mkPost('off', {
        date: new Date('2026-11-01'),
        category: 'comunita',
        events: [{ name: 'Off', date: new Date('2026-11-01'), time: '10:00', cancelled: true }],
      } as Partial<BlogEntry['data']> & { date: Date }),
      mkPost('half', {
        date: new Date('2026-11-14'),
        category: 'comunita',
        events: [
          { name: 'Main', date: new Date('2026-11-14'), time: '09:30' },
          { name: 'Side', date: new Date('2026-11-15'), time: '09:30', cancelled: true },
        ],
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it');
    expect(out.find((e) => e.url.includes('off'))?.title).toBe('[ANNULLATO] Post off');
    expect(out.find((e) => e.url.includes('off'))?.cancelled).toBe(true);
    expect(out.find((e) => e.url.includes('half'))?.title).toBe('Post half');
    expect(out.find((e) => e.url.includes('half'))?.cancelled).toBeUndefined();
  });

  it('sets endDate spanning the last event date for a multi-day post', () => {
    const posts = [
      mkPost('play', {
        date: new Date('2026-05-22'),
        title: 'PLAY',
        category: 'comunita',
        events: [
          { name: 'Demo', date: new Date('2026-05-22'), time: '9:00' },
          { name: 'Demo', date: new Date('2026-05-23'), time: '9:00' },
          { name: 'Demo', date: new Date('2026-05-24'), time: '9:00' },
        ],
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it').filter((e) => e.url.includes('play'));
    expect(out).toHaveLength(1);
    expect(out[0].date).toBe('2026-05-22');
    expect(out[0].endDate).toBe('2026-05-24');
  });

  it('leaves endDate undefined for a single-day post', () => {
    const posts = [
      mkPost('one-day', {
        date: new Date('2026-09-19'),
        title: 'Solo',
        category: 'comunita',
        events: [{ name: 'Solo', date: new Date('2026-09-19'), time: '10:00' }],
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it').filter((e) => e.url.includes('one-day'));
    expect(out[0].endDate).toBeUndefined();
  });

  it('uses post.date even when events are scheduled later (matches comunita/principato logic)', () => {
    const posts = [
      mkPost('solo-event', {
        date: new Date('2026-09-19'),
        title: 'Rise of the Nephtali',
        category: 'comunita',
        events: [{ name: 'Rise of the Nephtali', date: new Date('2026-09-19'), time: '10:00' }],
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it').filter((e) => e.url.includes('solo-event'));
    expect(out).toHaveLength(1);
    expect(out[0].title).toBe('Rise of the Nephtali');
    expect(out[0].date).toBe('2026-09-19');
  });

  it('emits one card even when all league events are period-only or placeholders', () => {
    const posts = [
      mkPost('league', {
        date: new Date('2026-07-15'),
        title: 'League',
        category: 'comunita',
        events: [
          { name: 'Period entry', date: new Date('2026-05-01'), time: '', period: 'May-Jun' },
          { name: 'Placeholder', date: new Date('2026-07-01'), time: '' },
          { name: 'Real night', date: new Date('2026-07-15'), time: '20:00' },
        ],
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it').filter((e) => e.url.includes('league'));
    expect(out.map((e) => e.title)).toEqual(['League']);
    expect(out[0].date).toBe('2026-07-15');
  });

  it('keeps a league to one card at the post date, whatever its game days say', () => {
    const posts = [
      mkPost('lega-milano', {
        date: new Date('2026-05-17'),
        title: 'Lega Cittadina',
        excerpt: 'shared excerpt',
        category: 'comunita',
        tags: ['milano', 'lega'],
        events: [
          { name: 'Giornata 1', date: new Date('2026-05-17'), time: '14:00' },
          { name: 'Giornata 2', date: new Date('2026-07-12'), time: '14:00' },
          { name: 'Giornata 3', date: new Date('2026-10-11'), time: '14:00' },
        ],
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it').filter((e) => e.url.includes('lega-milano'));
    // One piece of news, not one card per game day.
    expect(out.map((e) => e.title)).toEqual(['Lega Cittadina']);
    expect(out[0].date).toBe('2026-05-17');
    // And a single day: spanning to the last game day would read as "ongoing"
    // and pin the homepage to the league's opening month.
    expect(out[0].endDate).toBeUndefined();
  });

  it('falls back to post.date for posts with no events/stages', () => {
    const posts = [
      mkPost('article', {
        date: new Date('2026-03-16'),
        title: 'Nasce il Principato di Elba',
        excerpt: 'A new domain appears',
        category: 'comunita',
        articleOnly: true,
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it').filter((e) => e.url.includes('article'));
    expect(out).toHaveLength(1);
    expect(out[0].date).toBe('2026-03-16');
    expect(out[0].title).toBe('Nasce il Principato di Elba');
    expect(out[0].excerpt).toBe('A new domain appears');
  });

  it('emits one entry per tour stage with IT<yy> - <name> title', () => {
    const posts = [
      mkPost('tour', {
        date: new Date('2026-01-01'),
        category: 'tour',
        excerpt: 'tour excerpt',
        stages: [
          { name: 'STAGE A', number: 1, cities: ['x'], date: new Date('2026-04-10'), time: '10:00' },
          {
            name: 'STAGE B',
            number: 2,
            cities: ['y'],
            date: new Date('2026-06-20'),
            time: '10:00',
            description: 'Specific desc',
          },
        ],
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it').filter((e) => e.url.includes('tour'));
    expect(out.map((e) => e.title)).toEqual(['IT26 - STAGE A', 'IT26 - STAGE B']);
    expect(out[0].excerpt).toBe('tour excerpt');
    expect(out[1].excerpt).toBe('Specific desc');
  });

  it('output is sorted ascending by date', () => {
    const posts = [
      mkPost('a', {
        date: new Date('2026-12-01'),
        category: 'comunita',
        articleOnly: true,
      } as Partial<BlogEntry['data']> & { date: Date }),
      mkPost('b', {
        date: new Date('2026-01-01'),
        category: 'comunita',
        articleOnly: true,
      } as Partial<BlogEntry['data']> & { date: Date }),
    ];
    const out = getCommunityTimeline(posts, 'it');
    for (let i = 1; i < out.length; i++) {
      expect(out[i].date >= out[i - 1].date).toBe(true);
    }
  });
});

describe('extractCalendarEvents imageFill', () => {
  const event = { name: 'Torneo', date: new Date('2026-12-13'), time: '09:30' };
  const find = (posts: BlogEntry[], id: string) =>
    extractCalendarEvents(posts, 'it').find((e) => e.id === `comunita/${id}/2026-12-13`)!;

  it('keeps the poster letterboxed', () => {
    const p = mkPost('poster', {
      date: new Date('2026-12-13'),
      poster: '/p.webp',
      featuredImage: '/p.webp',
      events: [event],
    } as Partial<BlogEntry['data']> & { date: Date });
    expect(find([p], 'poster').imageFill).toBe(false);
  });

  it('fills the frame when the post has no poster (principato header)', () => {
    const p = mkPost('header', {
      date: new Date('2026-12-13'),
      featuredImage: '/images/headers/header-barga.webp',
      events: [event],
    } as Partial<BlogEntry['data']> & { date: Date });
    expect(find([p], 'header').imageFill).toBe(true);
  });
});

describe("extractCalendarEvents: time 'tbd'", () => {
  const mk = (id: string, category: string, events: { name: string; date: Date; time: string; type?: string }[]) =>
    mkPost(id, { date: events[0].date, category, events } as Partial<BlogEntry['data']> & { date: Date });

  it('prints no time for a non-tournament event and TBD for a tournament', () => {
    const altro = mk('wos', 'comunita', [{ name: 'Week', date: new Date('2026-10-18'), time: 'tbd', type: 'altro' }]);
    const gp = mk('gp', 'grand-prix', [{ name: 'GP', date: new Date('2026-10-18'), time: 'tbd' }]);
    const out = extractCalendarEvents([altro, gp], 'it');
    expect(out.find((e) => e.id === 'comunita/wos/2026-10-18')?.time).toBe('');
    expect(out.find((e) => e.id === 'grand-prix/gp/2026-10-18')?.time).toBe('TBD');
  });

  it('keeps a cancelled tournament, tagged and flagged, next to the others of the post', () => {
    const p = mkPost('weekend', {
      date: new Date('2026-11-14'),
      category: 'comunita',
      events: [
        { name: 'Main', date: new Date('2026-11-14'), time: '09:30' },
        { name: 'Side', date: new Date('2026-11-15'), time: '09:30', cancelled: true },
      ],
    } as Partial<BlogEntry['data']> & { date: Date });
    const out = extractCalendarEvents([p], 'it');
    const main = out.find((e) => e.id === 'comunita/weekend/2026-11-14');
    const side = out.find((e) => e.id === 'comunita/weekend/2026-11-15');
    expect(main?.title).toBe('Main');
    expect(main?.cancelled).toBeUndefined();
    expect(side?.title).toBe('[ANNULLATO] Side');
    expect(side?.cancelled).toBe(true);
    expect(extractCalendarEvents([p], 'en').find((e) => e.id === side?.id)?.title).toBe('[CANCELLED] Side');
  });

  it('puts the tag after the Inizia/Fine prefix of a multi-day event', () => {
    const p = mkPost('long', {
      date: new Date('2026-11-14'),
      category: 'grand-prix',
      events: [
        {
          name: 'GP',
          date: new Date('2026-11-14'),
          endDate: new Date('2026-11-15'),
          time: '09:30',
          cancelled: true,
        },
      ],
    } as Partial<BlogEntry['data']> & { date: Date });
    expect(extractCalendarEvents([p], 'it').map((e) => e.title)).toEqual([
      'Inizia: [ANNULLATO] GP',
      'Fine: [ANNULLATO] GP',
    ]);
  });

  it('keeps a real event on the 1st of the month even without a start time', () => {
    // Undecided days are explicit (`hideDate` on stages, `period` on events):
    // the 1st of the month is a day like any other.
    const p = mk('first', 'comunita', [{ name: 'X', date: new Date('2026-11-01'), time: 'tbd' }]);
    expect(extractCalendarEvents([p], 'it').some((e) => e.id === 'comunita/first/2026-11-01')).toBe(true);
  });
});

describe('extractCalendarEvents: tour stages', () => {
  const stage = (name: string, date: string, extra: Record<string, unknown> = {}) => ({
    name,
    number: 1,
    date: new Date(date),
    cities: ['milano'],
    ...extra,
  });
  const tour = mkPost('tour-2027', {
    date: new Date('2027-01-01'),
    category: 'tour',
    poster: '/tour/poster.webp',
    stages: [
      stage('Con orario', '2027-02-14', { time: '10:00', format: 'V5', rounds: 3 }),
      stage('Senza orario', '2027-03-14'),
      stage('Orario da definire', '2027-04-14', { time: 'tbd' }),
      // The 1st of the month is a real day: only `hideDate` hides a stage.
      stage('Primo del mese', '2027-05-01'),
      stage('Nascosta', '2027-06-14', { hideDate: true }),
      stage('Annullata', '2027-07-14', { time: '10:00', cancelled: true }),
    ],
  } as Partial<BlogEntry['data']> & { date: Date });

  const out = extractCalendarEvents([tour], 'it').filter((e) => e.category === 'tour');

  it('emits one entry per dated, visible stage with the IT<yy> - name title, a cancelled one tagged', () => {
    expect(out.map((e) => e.title)).toEqual([
      'IT27 - Con orario',
      'IT27 - Senza orario',
      'IT27 - Orario da definire',
      'IT27 - Primo del mese',
      '[ANNULLATO] IT27 - Annullata',
    ]);
    expect(out.map((e) => !!e.cancelled)).toEqual([false, false, false, false, true]);
  });

  it('keeps a real time and marks missing or tbd times as TBD for the browser script', () => {
    expect(out.map((e) => e.time)).toEqual(['10:00', 'TBD', 'TBD', 'TBD', '10:00']);
  });

  it('localizes an unannounced format', () => {
    expect(out[0].format).toBe('V5 - 3 Round + Finale');
    expect(out[1].format).toBe('Da definire');
  });
});

describe('extractCalendarEvents duplicates', () => {
  it('lists each Archon tournament once per day, from the GP/NC post when it is also a tour stage', async () => {
    const { getCollection } = await import('astro:content');
    const events = extractCalendarEvents(await getCollection('blog'), 'it');
    const keys = events.filter((e) => e.archonUrl).map((e) => `${e.date} ${e.archonUrl}`);
    expect(keys.length).toBe(new Set(keys).size);
    // NC 2025 side event = Tour 2025 Modena stage
    const day = events.filter((e) => e.date === '2025-03-02');
    expect(day).toHaveLength(1);
    expect(day[0].category).not.toBe('tour');
  });
});

describe('extractCalendarEvents: European Championship', () => {
  const mk = (id: string, category: string, date: string, name: string) =>
    mkPost(id, { date: new Date(date), category, events: [{ name, date: new Date(date), time: '10:00' }] } as Partial<
      BlogEntry['data']
    > & { date: Date });

  it('puts the EC on the calendar, but no edition older than the first Italian event', () => {
    const out = extractCalendarEvents(
      [
        mk('gp', 'grand-prix', '2019-11-23', 'GP'),
        mk('ec-2027', 'europeo', '2027-10-30', 'MAIN EVENT: EC 2027 Day 1'),
        mk('ec-2018', 'europeo', '2018-10-06', 'MAIN EVENT: EC 2018 Day 1'),
      ],
      'it',
    );
    expect(out.find((e) => e.id === 'europeo/ec-2027/2027-10-30')?.title).toBe('MAIN EVENT: EC 2027 Day 1');
    expect(out.some((e) => e.id.startsWith('europeo/ec-2018/'))).toBe(false);
  });
});
