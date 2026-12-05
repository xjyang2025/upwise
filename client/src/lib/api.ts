// Thin fetch wrapper. Every mutation carries the CSRF header the server requires.
export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: any) { super(message); }
}
let serverOffset = 0; // server clock − client clock (ms), refreshed from every response
export const serverNow = () => Date.now() + serverOffset;
// Who this window believes is signed in (undefined until known). Sent with every request so the server can
// tell when another window has signed in as someone else: all windows share one sign-in cookie.
let knownUser: string | null | undefined;
export const setKnownUser = (id: string | null | undefined) => { knownUser = id; };
/** Set when this window itself signs in or out, so it carries on instead of reloading like other windows do. */
let ownAuthChange = false;
export const takeOwnAuthChange = () => { const v = ownAuthChange; ownAuthChange = false; return v; };

async function req<T>(method: string, url: string, body?: unknown, opts: { form?: FormData; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { "x-upwise": "1" };
  if (knownUser !== undefined && !url.startsWith("/auth/")) headers["x-upwise-user"] = knownUser ?? "";
  if (method !== "GET" && url.startsWith("/auth/")) ownAuthChange = true;
  let payload: BodyInit | undefined;
  if (opts.form) payload = opts.form;
  else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
  let res: Response;
  try {
    res = await fetch(`/api${url}`, { method, headers, body: payload, credentials: "same-origin", signal: opts.signal });
  } catch (e: any) {
    if (e?.name === "AbortError") throw e;
    throw new ApiError(0, "You appear to be offline. Check your connection and try again.", "offline");
  }
  const st = res.headers.get("x-server-time");
  if (st) serverOffset = new Date(st).getTime() - Date.now();
  const ct = res.headers.get("content-type") ?? "";
  const data = ct.includes("application/json") ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith("/auth/")) window.dispatchEvent(new Event("upwise:signed-out"));
    if (res.status === 409 && data?.code === "session_changed") window.dispatchEvent(new Event("upwise:session-changed"));
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data?.code, data?.details);
  }
  return data as T;
}
export const api = {
  get: <T = any>(u: string, signal?: AbortSignal) => req<T>("GET", u, undefined, { signal }),
  post: <T = any>(u: string, b?: unknown) => req<T>("POST", u, b ?? {}),
  put: <T = any>(u: string, b?: unknown) => req<T>("PUT", u, b),
  patch: <T = any>(u: string, b?: unknown) => req<T>("PATCH", u, b),
  del: <T = any>(u: string) => req<T>("DELETE", u),
  upload: <T = any>(u: string, form: FormData, method = "POST") => req<T>(method, u, undefined, { form }),
};
export const qs = (o: Record<string, unknown>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v)); const s = p.toString(); return s ? `?${s}` : ""; };
