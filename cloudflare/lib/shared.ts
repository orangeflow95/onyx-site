export interface Env {
  KV: KVNamespace;
  ADMIN_TOKEN?: string;
  IP_SALT?: string;
  SITE_ORIGINS?: string;
}

export interface Signup {
  id: string;
  email: string;
  name?: string;
  iphone?: string;
  note?: string;
  created: string;
  status: "pending" | "invited" | "declined";
  invited?: string;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

export const problem = (status: number, error: string) => json({ error }, status);

export async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares without stopping at the first difference. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function randomId(prefix: string): string {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return `${prefix}_${btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}
