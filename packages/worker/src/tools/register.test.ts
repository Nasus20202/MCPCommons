import type { McpServer } from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { createLogger } from '../logger.ts';
import { toolCatalog } from './catalog.ts';
import { defineTool, Kind } from './define.ts';
import { annotationsOf, registerTools, type ToolErrors } from './register.ts';

class ApiError extends Error {}

const errors: ToolErrors = {
  kind: (error) => (error instanceof ApiError ? 'api' : 'internal'),
  isReportable: (error): error is Error => error instanceof ApiError,
};

const lines: string[] = [];
const logger = createLogger('debug', (_level, line) => lines.push(line));

const ok = defineTool({
  name: 'ok',
  description: 'Works.',
  kind: Kind.Read,
  input: z.object({}),
  run: () => Promise.resolve({ fine: true }),
});

const fails = defineTool({
  name: 'fails',
  description: 'Fails.',
  kind: Kind.Read,
  input: z.object({}),
  run: () => Promise.reject(new ApiError('upstream said no')),
});

const buggy = defineTool({
  name: 'buggy',
  description: 'Throws a bug.',
  kind: Kind.Read,
  input: z.object({}),
  run: () => Promise.reject(new Error('secret detail')),
});

type Handler = (args: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;

function fakeServer() {
  const handlers = new Map<string, Handler>();
  const server = {
    registerTool: (name: string, _config: unknown, handler: Handler) => handlers.set(name, handler),
  } as unknown as McpServer;
  return { server, handlers };
}

describe('annotationsOf', () => {
  it('maps the tool kind to MCP annotations', () => {
    expect(annotationsOf(ok)).toEqual({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
  });
});

describe('toolCatalog', () => {
  it('describes each tool with its JSON schema', () => {
    const [info] = toolCatalog([ok]);
    expect(info).toMatchObject({
      name: 'ok',
      description: 'Works.',
      readOnly: true,
      destructive: false,
    });
    expect(info?.inputSchema).toMatchObject({ type: 'object', properties: {} });
  });
});

describe('registerTools', () => {
  it('returns the content of a successful tool', async () => {
    const { server, handlers } = fakeServer();
    registerTools(server, { client: undefined, logger }, [ok], errors);
    const result = await handlers.get('ok')?.({});
    expect(result).toEqual({ content: [{ type: 'text', text: '{"fine":true}' }] });
  });

  it('counts the bytes of image and resource blocks too', async () => {
    const withImage = {
      name: 'with-image',
      description: 'Returns text and an image.',
      kind: Kind.Read,
      input: z.object({}),
      execute: () =>
        Promise.resolve([
          { type: 'text' as const, text: 'hi' },
          { type: 'image' as const, data: 'AAAA', mimeType: 'image/png' },
          { type: 'resource' as const, resource: { uri: 'x', blob: 'BB' } },
        ]),
    };
    const { server, handlers } = fakeServer();
    registerTools(server, { client: undefined, logger }, [withImage], errors);
    const result = await handlers.get('with-image')?.({});
    expect(result?.content).toHaveLength(3);
  });

  it('logs the fields the server asks for', async () => {
    const { server, handlers } = fakeServer();
    registerTools(server, { client: undefined, logger }, [ok], errors, {
      logFields: () => ({ effect: 'read' }),
    });
    await handlers.get('ok')?.({});
    expect(lines.join('\n')).toContain('"effect":"read"');
  });

  it('logs argument keys, never values', async () => {
    lines.length = 0;
    const { server, handlers } = fakeServer();
    registerTools(server, { client: undefined, logger }, [ok], errors);
    await handlers.get('ok')?.({ courseId: 123, secret: 'do-not-log' });
    const logged = lines.join('\n');
    expect(logged).toContain('"args":["courseId","secret"]');
    expect(logged).not.toContain('do-not-log');
    expect(logged).not.toContain('123');
  });

  it('reports a provider error to the model, and hides a bug', async () => {
    const { server, handlers } = fakeServer();
    registerTools(server, { client: undefined, logger }, [fails, buggy], errors);

    expect(await handlers.get('fails')?.({})).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'upstream said no' }],
    });
    expect(await handlers.get('buggy')?.({})).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'Internal error' }],
    });
    expect(lines.join('\n')).toContain('[tool] failed unexpectedly');
  });
});
