/**
 * The result shapes every MCP server returns, so a model reading one server already knows the others.
 *
 * - A list tool returns `{ total, count, <items>: [...] }`: `total` is how many matched the filters, `count` how
 *   many are in this response (they differ when a `limit` cut the list). Never a bare array.
 * - A single-item tool returns the item itself.
 * - A missing item is `notFound(...)`: `{ error: "..." }`.
 * - Timestamps are ISO 8601 with an offset (see `time.ts`), never Unix seconds or a `Z` time.
 */

/** A list result: the named array plus how many matched and how many are shown. */
export interface ListResult {
  total: number;
  count: number;
  [key: string]: unknown;
}

/**
 * Wraps a list in the standard envelope. `total` defaults to the length of `items`; pass it when a `limit` cut
 * the list, so the model knows there is more.
 */
export function listResult<T>(key: string, items: T[], total: number = items.length): ListResult {
  return { total, count: items.length, [key]: items };
}

/** The result of a tool asked for something that does not exist. */
export interface NotFound {
  error: string;
}

/** A missing item: the message says what was not found and which tool lists the ids. */
export function notFound(message: string): NotFound {
  return { error: message };
}
