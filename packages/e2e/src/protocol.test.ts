import type { ServerResponse } from 'node:http';

import { describe, expect, it } from 'vitest';

import { anthropic } from './anthropic.ts';
import { chat } from './chat.ts';
import { asArray, asRecord, strings, textOfBody } from './protocol.ts';
import { responses } from './responses.ts';

/** A stand-in for the response object `respond` writes to. */
function fakeResponse() {
  const chunks: string[] = [];
  const res = {
    writeHead: () => res,
    write: (chunk: string) => chunks.push(chunk),
    end: () => undefined,
  } as unknown as ServerResponse;
  return { res, text: () => chunks.join('') };
}

describe('protocol helpers', () => {
  it('coerces non-objects and non-arrays', () => {
    expect(asRecord(null)).toEqual({});
    expect(asRecord({ a: 1 })).toEqual({ a: 1 });
    expect(asArray('x')).toEqual([]);
    expect(asArray([1])).toEqual([1]);
  });

  it('collects every string in a nested body', () => {
    expect([...strings({ a: ['x', { b: 'y' }], c: 1 })]).toEqual(['x', 'y']);
    expect(textOfBody({ a: 'x' })).toBe('x');
  });
});

describe('anthropic protocol', () => {
  it('matches /v1/messages and parses tools and tool results', () => {
    expect(anthropic.matches('POST', '/v1/messages')).toBe(true);
    expect(anthropic.matches('GET', '/v1/messages')).toBe(false);
    const parsed = anthropic.parse({
      tools: [{ name: 'mcp__mojapg__list_studies' }],
      messages: [
        {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 'call_1', content: [{ type: 'text', text: 'ok' }] }],
        },
      ],
    });
    expect(parsed.tools).toEqual(['mcp__mojapg__list_studies']);
    expect(parsed.outputs).toEqual([{ callId: 'call_1', text: 'ok', images: 0 }]);
  });

  it('responds with a tool call or with text', () => {
    const call = fakeResponse();
    anthropic.respond(call.res, { kind: 'call', callId: 'c1', name: 'list_studies', args: {} });
    expect(call.text()).toContain('tool_use');
    expect(call.text()).toContain('list_studies');

    const text = fakeResponse();
    anthropic.respond(text.res, { kind: 'text', text: 'done' });
    expect(text.text()).toContain('done');
  });
});

describe('chat protocol', () => {
  it('matches /chat/completions and parses tool messages', () => {
    expect(chat.matches('POST', '/v1/chat/completions')).toBe(true);
    const parsed = chat.parse({
      tools: [{ function: { name: 'list_studies' } }],
      messages: [{ role: 'tool', tool_call_id: 'c1', content: 'ok' }],
    });
    expect(parsed.tools).toEqual(['list_studies']);
    expect(parsed.outputs).toEqual([{ callId: 'c1', text: 'ok', images: 0 }]);
  });

  it('responds with a tool call or with text', () => {
    const call = fakeResponse();
    chat.respond(call.res, { kind: 'call', callId: 'c1', name: 'list_studies', args: {} });
    expect(call.text()).toContain('tool_calls');
    expect(call.text()).toContain('[DONE]');
  });
});

describe('responses protocol', () => {
  it('matches /responses and parses function calls and their outputs', () => {
    expect(responses.matches('POST', '/v1/responses')).toBe(true);
    const parsed = responses.parse({
      tools: [{ type: 'namespace', name: 'mcp__mojapg', tools: [{ name: 'list_studies' }] }],
      input: [{ type: 'function_call_output', call_id: 'c1', output: [{ type: 'input_text', text: 'ok' }] }],
    });
    expect(parsed.tools).toEqual(['mcp__mojapg__list_studies']);
    expect(parsed.outputs).toEqual([{ callId: 'c1', text: 'ok', images: 0 }]);
  });

  it('responds with a function call or with text', () => {
    const call = fakeResponse();
    responses.respond(call.res, { kind: 'call', callId: 'c1', name: 'mcp__x__tool', args: { a: 1 } });
    expect(call.text()).toContain('function_call');
    expect(call.text()).toContain('"namespace":"mcp__x"');
    expect(call.text()).toContain('"name":"tool"');
  });
});
