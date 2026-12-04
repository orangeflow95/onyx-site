// POST /api/signup: the beta sign-up form. Stores the sign-up in KV for the developer to invite.
import { type Env, type Signup, json, problem, randomId, sha256 } from "../../lib/shared.ts";

const PER_DAY = 5;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cors(env: Env, origin: string | null): Record<string, string> {
  const allowed = (env.SITE_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  return origin && allowed.includes(origin)
    ? { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "Origin" }
    : { vary: "Origin" };
}

const text = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => {
  const h = cors(env, request.headers.get("origin"));
  return new Response(null, { status: h["access-control-allow-origin"] ? 204 : 403, headers: h });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const h = cors(env, request.headers.get("origin"));
  const reply = (r: Response) => { for (const [k, v] of Object.entries(h)) r.headers.set(k, v); return r; };

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return reply(problem(400, "check the form"));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 200 || body.agree !== true) return reply(problem(400, "check the form"));
  // Honeypot: people leave it empty; bots fill it in. Pretend it worked.
  if (body.website) return reply(json({ ok: true }, 201));

  // At most PER_DAY sign-ups a day from one address; the address itself is never stored.
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const day = new Date().toISOString().slice(0, 10);
  const rateKey = `rate:${(await sha256(`${env.IP_SALT ?? ""}:${ip}`)).slice(0, 24)}:${day}`;
  const n = Number((await env.KV.get(rateKey)) ?? "0");
  if (n >= PER_DAY) return reply(problem(429, "too many sign-ups today; try again tomorrow"));
  await env.KV.put(rateKey, String(n + 1), { expirationTtl: 60 * 60 * 26 });

  const emailKey = `signup-email:${await sha256(email)}`;
  if (await env.KV.get(emailKey)) return reply(json({ ok: true, already: true }));
  const s: Signup = {
    id: randomId("u"),
    email,
    name: text(body.name, 80),
    iphone: text(body.iphone, 60),
    note: text(body.note, 1000),
    created: new Date().toISOString(),
    status: "pending",
  };
  await env.KV.put(`signup:${s.id}`, JSON.stringify(s));
  await env.KV.put(emailKey, s.id);
  return reply(json({ ok: true }, 201));
};

