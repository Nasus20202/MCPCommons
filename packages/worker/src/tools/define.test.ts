import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { defineTool, Kind, limitResult, MAX_RESULT_CHARS } from './define.ts';

const context = { client: undefined, logger: undefined as never };

describe('defineTool', () => {
  it('validates input, runs and returns one JSON text block', async () => {
    const tool = defineTool({
      name: 'echo',
      description: 'Echoes.',
      kind: Kind.Read,
      input: z.object({ text: z.string() }),
      run: (_context, { text }) => Promise.resolve({ echoed: text }),
    });
    const content = await tool.execute(context, { text: 'hi' });
    expect(content).toEqual([{ type: 'text', text: '{"echoed":"hi"}' }]);
    expect(tool.kind.readOnly).toBe(true);
  });

  it('throws on invalid input', async () => {
    const tool = defineTool({
      name: 'echo',
      description: 'Echoes.',
      kind: Kind.Read,
      input: z.object({ text: z.string() }),
      run: () => Promise.resolve({}),
    });
    await expect(tool.execute(context, { text: 1 })).rejects.toThrow();
  });
});

describe('limitResult', () => {
  it('leaves a short result alone', () => {
    expect(limitResult('{"a":1}')).toBe('{"a":1}');
  });

  it('cuts a long one, says so, and stays within the cap', () => {
    const long = JSON.stringify({ items: Array.from({ length: 20_000 }, (_, i) => `item-${i}`) });
    const out = limitResult(long);
    expect(out.length).toBeLessThanOrEqual(MAX_RESULT_CHARS);
    const parsed = JSON.parse(out) as { truncated: boolean; partial: string; note: string };
    expect(parsed.truncated).toBe(true);
    expect(long.startsWith(parsed.partial)).toBe(true);
    expect(parsed.note).toContain('limit');
  });

  it('uses a provider note when given one', () => {
    const long = 'x'.repeat(MAX_RESULT_CHARS + 100);
    const parsed = JSON.parse(limitResult(long, 'Ask for less: a smaller `limit`.')) as { note: string };
    expect(parsed.note).toBe('Ask for less: a smaller `limit`.');
  });
});
