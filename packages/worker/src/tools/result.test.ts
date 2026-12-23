import { describe, expect, it } from 'vitest';

import { listResult, notFound } from './result.ts';

describe('listResult', () => {
  it('wraps a list with total and count', () => {
    expect(listResult('courses', [{ id: 1 }, { id: 2 }])).toEqual({
      total: 2,
      count: 2,
      courses: [{ id: 1 }, { id: 2 }],
    });
  });

  it('keeps a larger total when a limit cut the list', () => {
    expect(listResult('events', [{ id: 1 }], 5)).toEqual({ total: 5, count: 1, events: [{ id: 1 }] });
  });
});

describe('notFound', () => {
  it('is an error result with the message', () => {
    expect(notFound('No course with id 9.')).toEqual({ error: 'No course with id 9.' });
  });
});
