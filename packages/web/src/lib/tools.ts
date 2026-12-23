import type { TextSegment, ToolArgument } from './types/tools.ts';

/** The subset of a tool's JSON schema the UI renders. */
export interface SchemaProperty {
  type?: string;
  description?: string;
  default?: unknown;
  enum?: unknown[];
  /** For an array type, the type of its items. */
  items?: SchemaProperty;
}

/** One tool as the server's `/api/tools` describes it. */
export interface ToolInfo {
  name: string;
  description: string;
  readOnly: boolean;
  destructive?: boolean;
  inputSchema: {
    properties?: Record<string, SchemaProperty>;
    required?: string[];
  };
}

/** A short type label for an argument: its JSON type, its choices, or the type of its items. */
function typeOf(p: SchemaProperty & { items?: SchemaProperty }): string {
  if (p.enum) return p.enum.map(String).join(' | ');
  if (p.type === 'array' && p.items) return `${typeOf(p.items)}[]`;
  return p.type ?? 'any';
}

/** Flatten a tool's JSON schema into a list of arguments for display. */
export function toolArguments(tool: ToolInfo): ToolArgument[] {
  const required = new Set(tool.inputSchema.required ?? []);
  return Object.entries(tool.inputSchema.properties ?? {}).map(([name, p]) => ({
    name,
    type: typeOf(p),
    description: p.description,
    required: required.has(name),
    ...(p.default === undefined
      ? {}
      : { default: typeof p.default === 'string' ? p.default : JSON.stringify(p.default) }),
  }));
}

/** What a tool does, for its badge: reads, sends (or changes), or deletes. */
export function toolBadge(
  tool: Pick<ToolInfo, 'readOnly' | 'destructive'>,
): 'read-only' | 'sends' | 'deletes' {
  if (tool.readOnly) return 'read-only';
  return tool.destructive ? 'deletes' : 'sends';
}

/** How a tool's badge looks: its label and optional extra CSS class. */
export interface ToolBadge {
  text: string;
  style?: string;
}

/** Default badge mapping: read-only, sends, or deletes. */
export function defaultBadge(tool: Pick<ToolInfo, 'readOnly' | 'destructive'>): ToolBadge {
  const kind = toolBadge(tool);
  if (kind === 'read-only') return { text: 'read-only' };
  return kind === 'deletes'
    ? { text: 'deletes', style: 'badge-destructive' }
    : { text: 'sends', style: 'badge-sends' };
}

/** The first sentence of a tool description, without code backticks, for the collapsed view. */
export function summary(description: string): string {
  const first = /^[\s\S]+?[.!?:](?=\s+[A-Z`"'(]|$)/.exec(description)?.[0] ?? description;
  return first.replace(/`/g, '').replace(/[.:]$/, '');
}

/** Splits text on `backtick` spans so they can be rendered as code. An unmatched backtick stays plain text. */
export function codeSegments(text: string): TextSegment[] {
  return text
    .split(/(`[^`]+`)/)
    .filter((part) => part !== '')
    .map((part) =>
      part.length > 2 && part.startsWith('`') && part.endsWith('`')
        ? { text: part.slice(1, -1), code: true }
        : { text: part, code: false },
    );
}
