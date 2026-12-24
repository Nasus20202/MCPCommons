import type { ToolInfo } from './tools.ts';

interface ErrorBody {
  error?: string;
}

/** Reads the backend's `{ error }` message from a failed response, falling back to its status code. */
export async function readError(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as ErrorBody;
  return body.error ?? `Backend returned ${res.status}`;
}

/** Sends a request and returns its JSON body, or throws with the backend's message. */
export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(await readError(res));
  return (await res.json()) as T;
}

/** Loads the server's live tool catalog from `/api/tools`. */
export async function fetchTools<T extends ToolInfo = ToolInfo>(): Promise<T[]> {
  return (await request<{ tools: T[] }>('/api/tools')).tools;
}

/** Who is asking for access, for an authorization request (the query string the client sent). */
export const fetchAuthorizeContext = <T>(query: string): Promise<T> => request<T>(`/oauth/request${query}`);

/** Submits the consent form; resolves to the address to send the user back to, carrying the code. */
export async function submitConsent(fields: Record<string, string>): Promise<string> {
  const submitted = await request<{ redirectUrl: string }>('/oauth/authorize', {
    method: 'POST',
    body: new URLSearchParams(fields),
  });
  return submitted.redirectUrl;
}
