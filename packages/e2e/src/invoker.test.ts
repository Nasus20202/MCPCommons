import { describe, expect, it } from 'vitest';

import { anthropic } from './anthropic.ts';
import { codeModeTools, directTools, loadWithToolSearch } from './invoker.ts';
import type { ParsedRequest } from './protocol.ts';

const request = (overrides: Partial<ParsedRequest> = {}): ParsedRequest => ({
  tools: [],
  text: '',
  outputs: [],
  ...overrides,
});

describe('directTools', () => {
  const invoker = directTools(anthropic, 'mcp__mojapg__', loadWithToolSearch('mojapg'));

  it('invokes a tool the client offers', () => {
    const req = request({ tools: ['mcp__mojapg__list_studies'] });
    expect(invoker.invoke(req, 'list_studies', {})).toEqual({
      name: 'mcp__mojapg__list_studies',
      args: {},
    });
    expect(invoker.invoke(req, 'get_grades', {})).toBeUndefined();
  });

  it('offers the server’s own tool names, from tools or prose', () => {
    expect(invoker.offered(request({ tools: ['mcp__mojapg__list_studies'] }))).toEqual(['list_studies']);
    expect(invoker.offered(request({ text: 'mcp__mojapg__get_grades' }))).toEqual(['get_grades']);
  });

  it('probes with ToolSearch while the schemas are deferred', () => {
    const probe = invoker.probe(request({ tools: ['ToolSearch'], text: 'mcp__mojapg__list_studies' }));
    expect(probe?.name).toBe('ToolSearch');
    expect(probe?.args.query).toContain('mcp__mojapg__list_studies');
    expect(invoker.probe(request())).toBeUndefined();
  });
});

describe('codeModeTools', () => {
  const invoker = codeModeTools(anthropic, 'mojapg');

  it('invokes through the execute tool once the catalog is ready', () => {
    const ready = request({ tools: ['execute'], text: 'tools.mojapg.list_studies(' });
    expect(invoker.invoke(ready, 'list_studies', {})).toEqual({
      name: 'execute',
      args: { code: 'return await tools.mojapg.list_studies({});' },
    });
    expect(invoker.invoke(request({ tools: ['execute'] }), 'list_studies', {})).toBeUndefined();
  });

  it('offers the tools the catalog names', () => {
    expect(invoker.offered(request({ text: 'tools.mojapg.list_studies(x)' }))).toEqual(['list_studies']);
  });

  it('probes with a no-op execute', () => {
    expect(invoker.probe(request({ tools: ['execute'] }))?.args).toEqual({ code: 'return 0;' });
  });
});
