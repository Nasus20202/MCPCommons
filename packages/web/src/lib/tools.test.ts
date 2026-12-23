import { describe, expect, it } from 'vitest';

import { codeSegments, defaultBadge, summary, toolArguments, toolBadge, type ToolInfo } from './tools.ts';

const tool = (overrides: Partial<ToolInfo> = {}): ToolInfo => ({
  name: 't',
  description: 'Does a thing.',
  readOnly: true,
  destructive: false,
  inputSchema: {},
  ...overrides,
});

describe('toolArguments', () => {
  it('flattens properties, marks required ones and shows defaults', () => {
    const args = toolArguments(
      tool({
        inputSchema: {
          properties: {
            id: { type: 'integer', description: 'The id.' },
            kind: { enum: ['a', 'b'] },
            tags: { type: 'array', items: { type: 'string' } },
            limit: { type: 'number', default: 20 },
          },
          required: ['id'],
        },
      }),
    );
    expect(args).toEqual([
      { name: 'id', type: 'integer', description: 'The id.', required: true },
      { name: 'kind', type: 'a | b', description: undefined, required: false },
      { name: 'tags', type: 'string[]', description: undefined, required: false },
      { name: 'limit', type: 'number', description: undefined, required: false, default: '20' },
    ]);
  });
});

describe('toolBadge', () => {
  it('says what the tool does', () => {
    expect(toolBadge({ readOnly: true, destructive: false })).toBe('read-only');
    expect(toolBadge({ readOnly: false, destructive: false })).toBe('sends');
    expect(toolBadge({ readOnly: false, destructive: true })).toBe('deletes');
    expect(defaultBadge({ readOnly: true })).toEqual({ text: 'read-only' });
    expect(defaultBadge({ readOnly: false, destructive: false })).toEqual({
      text: 'sends',
      style: 'badge-sends',
    });
    expect(defaultBadge({ readOnly: false, destructive: true })).toEqual({
      text: 'deletes',
      style: 'badge-destructive',
    });
  });
});

describe('summary', () => {
  it('takes the first sentence without backticks', () => {
    expect(summary('List `courses`. Then more.')).toBe('List courses');
  });
});

describe('codeSegments', () => {
  it('splits on backtick spans, leaving an unmatched one as text', () => {
    expect(codeSegments('a `b` c')).toEqual([
      { text: 'a ', code: false },
      { text: 'b', code: true },
      { text: ' c', code: false },
    ]);
    expect(codeSegments('a `b')).toEqual([{ text: 'a `b', code: false }]);
  });
});
