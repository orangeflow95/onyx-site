#!/usr/bin/env node
/**
 * Onyx beta sign-ups, from the terminal.
 *
 *   npm run admin -- signups               who's waiting
 *   npm run admin -- all                   everyone, with their status
 *   npm run admin -- invite <u_id|email>   adds them to TestFlight (Apple emails the invite) and marks them invited
 *   npm run admin -- decline <u_id|email>
 *   npm run admin -- forget <u_id|email>   deletes the sign-up and takes them off TestFlight (privacy requests)
 *   npm run admin -- testflight-status     the TestFlight group and which builds its testers can install
 *
 * Needs ONYX_ADMIN_TOKEN, or reads ADMIN_TOKEN from .prod.vars (made by scripts/deploy.sh).
 * ONYX_SITE_URL points somewhere else (e.g. http://localhost:8788 for `npm run dev`).
 * TestFlight steps use the App Store Connect key on this Mac only (scripts/testflight.ts).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as testflight from "./testflight.ts";

const here = dirname(fileURLToPath(import.meta.url));
const base = (process.env.ONYX_SITE_URL || "https://onyxpodcast.pages.dev").replace(/\/$/, "");
const vars = join(here, "../.prod.vars");
const token = process.env.ONYX_ADMIN_TOKEN
  || (existsSync(vars) ? readFileSync(vars, "utf8").match(/^ADMIN_TOKEN=(.+)$/m)?.[1]?.trim() : undefined);
if (!token) {
  console.error("No admin token: set ONYX_ADMIN_TOKEN, or run scripts/deploy.sh once to make .prod.vars.");
  process.exit(1);
}

async function call(method: string, path: string): Promise<any> {
  const r = await fetch(`${base}/api/admin/${path}`, { method, headers: { authorization: `Bearer ${token}` } });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) { console.error(`${r.status}: ${data?.error ?? text}`); process.exit(1); }
  return data;
}

const line = (s: any) => `${s.id}  ${s.created.slice(0, 10)}  ${s.email}${s.name ? ` (${s.name})` : ""}${s.iphone ? `  ${s.iphone}` : ""}`
  + (s.note ? `\n    “${s.note}”` : "");

async function find(arg?: string) {
  if (!arg) { console.error("Which sign-up? Give its u_… id or email."); process.exit(1); }
  const s = (await call("GET", "signups")).find((x: any) => x.id === arg || x.email === arg.toLowerCase());
  if (!s) { console.error(`No sign-up ${arg}.`); process.exit(1); }
  return s;
}

const [cmd, arg] = process.argv.slice(2);
switch (cmd) {
  case "signups": {
    const all = await call("GET", "signups");
    const waiting = all.filter((s: any) => s.status === "pending");
    for (const s of waiting) console.log(line(s));
    console.log(`${waiting.length} waiting, ${all.length - waiting.length} done`);
    break;
  }
  case "all": for (const s of await call("GET", "signups")) console.log(`${s.status.padEnd(8)}  ${line(s)}`); break;
  case "invite": {
    const s = await find(arg);
    try {
      console.log(`TestFlight: ${await testflight.invite(s.email, s.name)}. Apple emails them the invite.`);
      await call("POST", `signups/${s.id}/invited`);
      console.log(`Marked ${s.id} invited.`);
    } catch (e) {
      console.error(`TestFlight: didn't work (${(e as Error).message}). Nothing was marked; try again.`);
      process.exit(1);
    }
    break;
  }
  case "decline": { const s = await find(arg); await call("POST", `signups/${s.id}/decline`); console.log(`Declined ${s.id}.`); break; }
  case "forget": {
    const s = await find(arg);
    try { console.log(`TestFlight: ${await testflight.remove(s.email)}.`); }
    catch (e) { console.error(`TestFlight: didn't work (${(e as Error).message}). Remove them by hand in App Store Connect.`); }
    await call("POST", `signups/${s.id}/delete`);
    console.log(`Deleted sign-up ${s.id}.`);
    break;
  }
  case "testflight-status": {
    const st = await testflight.status();
    console.log(`Group "${st.group}"${st.internal ? " (internal)" : ""}. Latest builds in it:\n${st.builds.map((b) => "  " + b).join("\n") || "  none"}`);
    console.log("Invited testers can install builds marked IN_BETA_TESTING. The first build in an external group needs Beta App Review.");
    break;
  }
  default:
    console.log("Commands: signups, all, invite, decline, forget, testflight-status. See the top of scripts/admin.ts.");
}
