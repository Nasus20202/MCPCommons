import * as z from 'zod/v4';

import type { ToolDefinition } from './define.ts';

/** The subset of JSON Schema the UI renders. */
export interface SchemaProperty {
  type?: string;
  description?: string;
  default?: unknown;
  enum?: unknown[];
}

export interface InputSchema {
  properties?: Record<string, SchemaProperty>;
  required?: string[];
}

/** One tool as the setup page shows it. */
export interface ToolInfo {
  name: string;
  description: string;
  /** Only reads from the API. */
  readOnly: boolean;
  /** Removes something that cannot be brought back. */
  destructive: boolean;
  inputSchema: InputSchema;
}

/** The tools as the web UI shows them; derived from the same definitions MCP clients see on `/mcp`. */
export function toolCatalog<Client>(tools: ToolDefinition<Client>[]): ToolInfo[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    readOnly: tool.kind.readOnly,
    destructive: tool.kind.destructive,
    inputSchema: z.toJSONSchema(tool.input, { io: 'input' }) as InputSchema,
  }));
}
