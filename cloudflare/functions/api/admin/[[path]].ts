// /api/admin/…: for scripts/admin.ts only (Bearer ADMIN_TOKEN).
//   GET  signups                     every sign-up, oldest first
//   POST signups/<id>/invited        marks it invited (after the script added them to TestFlight)
//   POST signups/<id>/decline
//   POST signups/<id>/delete         removes it entirely (someone asked to be forgotten)
import { type Env, type Signup, json, problem, sameText, sha256 } from "../../../lib/shared.ts";

export const onRequest: PagesFunction<Env> = async ({ request, env, params }) => {
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!env.ADMIN_TOKEN || !sameText(given, env.ADMIN_TOKEN)) return problem(401, "admin token needed");
  const parts = ([] as string[]).concat(params.path ?? []);

  if (request.method === "GET" && parts.join("/") === "signups") {
    const all: Signup[] = [];
    let cursor: string | undefined;
    do {
      const page = await env.KV.list({ prefix: "signup:", cursor });
      for (const k of page.keys) { const s = await env.KV.get<Signup>(k.name, "json"); if (s) all.push(s); }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return json(all.sort((a, b) => a.created.localeCompare(b.created)));
  }

  if (request.method === "POST" && parts[0] === "signups" && parts.length === 3) {
    const key = `signup:${parts[1]}`;
    const s = await env.KV.get<Signup>(key, "json");
    if (!s) return problem(404, "no such sign-up");
    if (parts[2] === "delete") {
      await env.KV.delete(key);
      await env.KV.delete(`signup-email:${await sha256(s.email)}`);
      return json({ ok: true, deleted: s.id });
    }
    if (parts[2] === "invited") { s.status = "invited"; s.invited = new Date().toISOString(); }
    else if (parts[2] === "decline") s.status = "declined";
    else return problem(404, "not found");
    await env.KV.put(key, JSON.stringify(s));
    return json(s);
  }
  return problem(404, "not found");
};
