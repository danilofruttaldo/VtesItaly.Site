import { describe, it, expect } from 'vitest';
import { activeCities, cities } from '../../src/data/cities';
import { useTranslations } from '../../src/utils/i18n';

describe('cities: active domains', () => {
  it('keeps every domain not marked active: false, in the same order', () => {
    expect(activeCities).toEqual(cities.filter((city) => city.active !== false));
  });

  it('has at least one active domain', () => {
    expect(activeCities.length).toBeGreaterThan(0);
  });
});

describe('home: domains subtitle', () => {
  it.each(['it', 'en'] as const)('%s takes the count from the data, not a hardcoded number', (locale) => {
    const subtitle = useTranslations(locale).home.domains_subtitle;
    expect(subtitle).toContain('{count}');
    expect(subtitle).not.toMatch(/\d/);
  });
});
