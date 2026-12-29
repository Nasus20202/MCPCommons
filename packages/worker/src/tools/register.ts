import type { McpServer } from '@modelcontextprotocol/server';

import type { ToolContent, ToolContext, ToolDefinition } from './define.ts';

/** A tool call slower than this is logged as a warning. */
const SLOW_MS = 5000;

/** The most argument keys logged per tool call, to keep log lines short. */
const MAX_ARG_KEYS = 10;

/**
 * The argument keys a tool was called with, as a compact summary for logs.
 * Only keys are logged, never values: argument values can carry personal data.
 */
function argKeysOf(args: unknown): string[] {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return [];
  return Object.keys(args).slice(0, MAX_ARG_KEYS);
}

export const annotationsOf = (tool: ToolDefinition) => ({
  readOnlyHint: tool.kind.readOnly,
  destructiveHint: tool.kind.destructive,
  idempotentHint: tool.kind.idempotent,
  openWorldHint: false,
});

/** Per-server tweaks to how a tool is registered. */
export interface RegisterOptions {
  /** The input schema a client sees, when it differs per caller (e.g. an argument the endpoint already fixes). */
  inputFor?: (tool: ToolDefinition) => ToolDefinition['input'];
  /** The annotations a client sees, when they differ per tool or server. */
  annotationsFor?: (tool: ToolDefinition) => ReturnType<typeof annotationsOf>;
  /** Extra fields to log with every tool outcome (e.g. the tool's effect). */
  logFields?: (tool: ToolDefinition) => Record<string, unknown>;
}

/** How the framework recognises a provider's errors, for the logs and for what the model is told. */
export interface ToolErrors {
  /** A short, non-sensitive label for why a tool failed (e.g. the HTTP status), for the logs. */
  kind(error: unknown): string;
  /** Whether the error's message is safe and useful to show to the model. */
  isReportable(error: unknown): error is Error;
}

/** Registers `tools` on `server`; each call acts as `context.client`'s credential owner. */
export function registerTools<Client>(
  server: McpServer,
  context: ToolContext<Client>,
  tools: ToolDefinition<Client>[],
  errors: ToolErrors,
  options: RegisterOptions = {},
): void {
  const inputFor = options.inputFor ?? ((tool: ToolDefinition<Client>) => tool.input);
  const annotationsFor = options.annotationsFor ?? annotationsOf;
  const logFields = options.logFields ?? (() => ({}));
  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: inputFor(tool),
        annotations: annotationsFor(tool),
      },
      (args) => runTool(tool, context, args, errors, logFields(tool)),
    );
  }
}

/** How much a result weighs, to spot tools whose output is too big for a model. */
function sizeOf(content: ToolContent[]): number {
  return content.reduce((sum, block) => {
    if (block.type === 'text') return sum + block.text.length;
    return sum + (block.type === 'resource' ? block.resource.blob.length : block.data.length);
  }, 0);
}

async function runTool<Client>(
  tool: ToolDefinition<Client>,
  context: ToolContext<Client>,
  args: unknown,
  errors: ToolErrors,
  extra: Record<string, unknown> = {},
) {
  const { logger } = context;
  const started = Date.now();
  const argKeys = argKeysOf(args);
  logger.debug(`[tool] ${tool.name} called`, { tool: tool.name, args: argKeys });
  try {
    const content = await tool.execute(context, args);
    const ms = Date.now() - started;
    const fields = { ...extra, tool: tool.name, ok: true, chars: sizeOf(content), ms, args: argKeys };
    if (ms >= SLOW_MS) logger.warn(`[tool] ${tool.name} ok but slow ${ms}ms`, fields);
    else logger.info(`[tool] ${tool.name} ok ${ms}ms`, fields);
    return { content };
  } catch (error) {
    const kind = errors.kind(error);
    const ms = Date.now() - started;
    logger.warn(`[tool] ${tool.name} failed (${kind}) ${ms}ms`, {
      ...extra,
      tool: tool.name,
      ok: false,
      error: kind,
      ms,
      args: argKeys,
    });
    // Errors from the API are meaningful to the model; anything else is a bug we must not leak.
    if (errors.isReportable(error)) {
      return { isError: true, content: [{ type: 'text' as const, text: error.message }] };
    }
    logger.error('[tool] failed unexpectedly', { tool: tool.name, error: String(error) });
    return { isError: true, content: [{ type: 'text' as const, text: 'Internal error' }] };
  }
}
