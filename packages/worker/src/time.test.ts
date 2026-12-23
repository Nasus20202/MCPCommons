import { describe, expect, it } from 'vitest';

import { isoAt, isoFromNaive } from './time.ts';

const WARSAW = 'Europe/Warsaw';

describe('isoAt', () => {
  it('renders winter time with +01:00 and summer time with +02:00', () => {
    expect(isoAt(1797235200, WARSAW)).toBe('2026-12-14T09:00:00+01:00');
    expect(isoAt(Date.parse('2026-07-01T07:00:00Z') / 1000, WARSAW)).toBe('2026-07-01T09:00:00+02:00');
  });

  it('handles the clock changes in March and October', () => {
    expect(isoAt(Date.parse('2026-03-29T00:59:00Z') / 1000, WARSAW)).toBe('2026-03-29T01:59:00+01:00');
    expect(isoAt(Date.parse('2026-03-29T01:00:00Z') / 1000, WARSAW)).toBe('2026-03-29T03:00:00+02:00');
    expect(isoAt(Date.parse('2026-10-25T00:59:00Z') / 1000, WARSAW)).toBe('2026-10-25T02:59:00+02:00');
    expect(isoAt(Date.parse('2026-10-25T01:00:00Z') / 1000, WARSAW)).toBe('2026-10-25T02:00:00+01:00');
  });

  it('works for another zone', () => {
    expect(isoAt(0, 'UTC')).toBe('1970-01-01T00:00:00+00:00');
    expect(isoAt(0, 'America/New_York')).toBe('1969-12-31T19:00:00-05:00');
  });
});

describe('isoFromNaive', () => {
  it('reads a naive timestamp as wall-clock time in the zone', () => {
    expect(isoFromNaive('2026-12-21 09:11:23', WARSAW)).toBe('2026-12-21T09:11:23+01:00');
    expect(isoFromNaive('2026-07-01 09:00:00', WARSAW)).toBe('2026-07-01T09:00:00+02:00');
  });

  it('settles the offset across a clock change', () => {
    expect(isoFromNaive('2026-03-29 02:30:00', WARSAW)).toBe('2026-03-29T03:30:00+02:00');
    expect(isoFromNaive('2026-10-25 02:30:00', WARSAW)).toBe('2026-10-25T02:30:00+01:00');
  });

  it('returns text that is not a date unchanged', () => {
    expect(isoFromNaive('not a date', WARSAW)).toBe('not a date');
  });
});
