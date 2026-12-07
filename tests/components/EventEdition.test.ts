/* EventEdition.astro renders grand-prix, nazionale and comunita event posts.
 * We pull real posts from the content collection (so the test exercises the
 * full Markdown render pipeline) and assert the layout-critical bits show
 * up: poster, venue, events, hotel, standings table. */
import { describe, it, expect, beforeAll } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { getCollection, type CollectionEntry } from 'astro:content';
import EventEdition from '../../src/components/EventEdition.astro';

let allPosts: CollectionEntry<'blog'>[];
let container: AstroContainer;

beforeAll(async () => {
  allPosts = await getCollection('blog');
  container = await AstroContainer.create();
});

function pickPost(predicate: (p: CollectionEntry<'blog'>) => boolean) {
  const post = allPosts.find(predicate);
  if (!post) throw new Error('test fixture: no post matched the predicate');
  return post;
}

async function renderEdition(post: CollectionEntry<'blog'>, locale: 'it' | 'en' = 'it') {
  return container.renderToString(EventEdition, {
    props: { post, locale },
    request: new Request(locale === 'en' ? 'http://localhost/en/' : 'http://localhost/'),
  });
}

describe('EventEdition', () => {
  it('renders a Grand Prix post with poster and venue address', async () => {
    const post = pickPost((p) => p.data.category === 'grand-prix' && (p.data.locale ?? 'it') === 'it');
    const html = await renderEdition(post);
    if (post.data.poster) expect(html).toContain('class="gp-poster"');
    if (post.data.venue?.address) expect(html).toContain(post.data.venue.address);
  });

  it('renders the standings table when standingsUrl is present', async () => {
    // Standings live either on the post or on the matching `events[]` entry
    // (multi-tournament pages: main event + side events).
    const post = pickPost(
      (p) =>
        p.data.category === 'grand-prix' &&
        (p.data.locale ?? 'it') === 'it' &&
        (!!p.data.standingsUrl || (p.data.events ?? []).some((ev) => ev.standingsUrl)),
    );
    const html = await renderEdition(post);
    // Standings table contains player names with rank cells; assert at least
    // one numeric rank cell renders (this is enough to prove the loader fired).
    expect(html.toLowerCase()).toMatch(/<td[^>]*>1<\/td>|>1<\/th>|class=["'][^"']*rank/);
  });

  it('renders a nazionale post with the same template (category branch)', async () => {
    const post = pickPost((p) => p.data.category === 'nazionale' && (p.data.locale ?? 'it') === 'it');
    const html = await renderEdition(post);
    expect(html.length).toBeGreaterThan(100);
    if (post.data.venue?.name) expect(html).toContain(post.data.venue.name);
  });

  it('renders a comunita event post with its venue', async () => {
    // A venue name with no character the renderer escapes (quotes, &).
    const post = pickPost(
      (p) =>
        p.data.category === 'comunita' &&
        /^[\w .-]+$/.test(p.data.venue?.name ?? '') &&
        (p.data.locale ?? 'it') === 'it',
    );
    const html = await renderEdition(post);
    expect(html).toContain(post.data.venue!.name);
  });

  it('throws on an unsupported category (defensive guard)', async () => {
    // tour is explicitly NOT supported by EventEdition (TourEdition handles it).
    const tourPost = pickPost((p) => p.data.category === 'tour');
    await expect(renderEdition(tourPost)).rejects.toThrow(/unsupported category/);
  });

  it('renders the EN variant of a Grand Prix post', async () => {
    const post = pickPost((p) => p.data.category === 'grand-prix' && p.data.locale === 'en');
    const html = await renderEdition(post, 'en');
    expect(html.length).toBeGreaterThan(100);
  });

  // The pricing column highlight (early vs regular vs both-inactive) is decided
  // at runtime against the user's "today", so the server has to emit enough
  // metadata for the inline script in Base.astro to recompute the state. Lock
  // the wire format down so future refactors don't silently break the runtime.
  it('emits temporal-pricing markers on the pricing table when both deadlines exist', async () => {
    const post = pickPost(
      (p) =>
        p.data.category === 'grand-prix' &&
        (p.data.locale ?? 'it') === 'it' &&
        !!p.data.earlyDeadlineDate &&
        (p.data.pricing?.length ?? 0) > 0,
    );
    const html = await renderEdition(post);
    expect(html).toMatch(/<table[^>]*\bdata-temporal-pricing\b/);
    expect(html).toMatch(/data-event-last-date="\d{4}-\d{2}-\d{2}"/);
    expect(html).toMatch(/data-early-deadline-date="\d{4}-\d{2}-\d{2}"/);
    // Stable per-column classes the runtime targets when toggling active/inactive.
    expect(html).toContain('gp-price-cell--early');
    expect(html).toContain('gp-price-cell--regular');
  });

  it('offers no Archon button nor sign-up form for a tournament called off', async () => {
    // Every tournament of the post cancelled, with an Archon link and a form.
    const post = pickPost(
      (p) =>
        (p.data.locale ?? 'it') === 'it' &&
        (p.data.events ?? []).length > 0 &&
        (p.data.events ?? []).every((ev) => ev.cancelled && ev.archonUrl) &&
        (p.data.links ?? []).some((l) => /forms\.gle|docs\.google\.com\/forms/.test(l.url)),
    );
    const html = await renderEdition(post);
    expect(html).toContain('gp-cancelled');
    for (const ev of post.data.events ?? []) expect(html).not.toContain(ev.archonUrl!);
    expect(html).not.toMatch(/forms\.gle|docs\.google\.com\/forms/);
  });

  it('omits data-early-deadline-date when the post has no early deadline', async () => {
    const post = pickPost(
      (p) =>
        p.data.category === 'comunita' &&
        (p.data.locale ?? 'it') === 'it' &&
        !p.data.earlyDeadlineDate &&
        (p.data.pricing?.length ?? 0) > 0,
    );
    const html = await renderEdition(post);
    expect(html).toMatch(/<table[^>]*\bdata-temporal-pricing\b/);
    expect(html).not.toContain('data-early-deadline-date=');
  });
});
