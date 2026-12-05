/**
 * TestFlight invites through the App Store Connect API, run from your Mac by scripts/admin.ts.
 * Apple's private key stays on this Mac: it never goes to Cloudflare.
 *
 * Reads the Onyx app's Config/AppStoreConnect.env (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH), the same key
 * its scripts/testflight.sh uses. Set ONYX_ASC_ENV to point somewhere else (default: ../../../onyx/Config/AppStoreConnect.env,
 * the onyx folder next to this repo). ONYX_TESTFLIGHT_GROUP picks the group (default "Testers", the external beta group since 2026-12-05;
 * "Beta 1" holds the first few testers). ONYX_TESTFLIGHT_LIMIT caps the group (default 100).
 */
import { createPrivateKey, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BUNDLE_ID_SUFFIX = ".onyx";
const API = "https://api.appstoreconnect.apple.com/v1";

function config() {
  const file = process.env.ONYX_ASC_ENV || join(dirname(fileURLToPath(import.meta.url)), "../../../onyx/Config/AppStoreConnect.env");
  const env: Record<string, string> = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z_]+)=["']?(.*?)["']?\s*$/);
      if (m) env[m[1]] = m[2];
    }
  }
  const get = (k: string) => process.env[k] || env[k];
  const keyId = get("ASC_KEY_ID"), issuer = get("ASC_ISSUER_ID"), keyPath = get("ASC_KEY_PATH");
  if (!keyId || !issuer || !keyPath) throw new Error(`App Store Connect key not found (looked in ${file})`);
  return { keyId, issuer, key: readFileSync(keyPath.replace(/^~/, homedir()), "utf8") };
}

function token(): string {
  const { keyId, issuer, key } = config();
  const b64 = (x: object | Buffer) => Buffer.from(x instanceof Buffer ? x : JSON.stringify(x)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "ES256", kid: keyId, typ: "JWT" })}.${b64({ iss: issuer, iat: now, exp: now + 15 * 60, aud: "appstoreconnect-v1" })}`;
  const sig = sign("sha256", Buffer.from(body), { key: createPrivateKey(key), dsaEncoding: "ieee-p1363" });
  return `${body}.${b64(sig)}`;
}

async function api(method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
  const r = await fetch(path.startsWith("http") ? path : API + path, {
    method,
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}

function fail(what: string, r: { status: number; data: any }): never {
  const e = r.data?.errors?.[0];
  throw new Error(`${what}: ${r.status} ${e?.detail ?? e?.title ?? ""}`.trim());
}

/** Onyx's App Store Connect app and its TestFlight group. */
export async function group(name = process.env.ONYX_TESTFLIGHT_GROUP || "Testers") {
  const apps = await api("GET", "/apps?limit=200&fields[apps]=bundleId,name");
  if (apps.status !== 200) fail("listing apps", apps);
  const app = apps.data.data.find((a: any) => a.attributes.bundleId.endsWith(BUNDLE_ID_SUFFIX));
  if (!app) throw new Error(`no app with a bundle ID ending ${BUNDLE_ID_SUFFIX}`);
  const groups = await api("GET", `/apps/${app.id}/betaGroups?limit=50`);
  if (groups.status !== 200) fail("listing TestFlight groups", groups);
  const g = groups.data.data.find((x: any) => x.attributes.name === name);
  if (!g) throw new Error(`no TestFlight group called "${name}" (have: ${groups.data.data.map((x: any) => x.attributes.name).join(", ")})`);
  return { app: app.id as string, id: g.id as string, name, internal: !!g.attributes.isInternalGroup };
}

/**
 * Adds `email` to the group; Apple emails the invite (for an external group, once a build in it
 * has passed beta review). Someone already a tester elsewhere is added to the group instead.
 */
export async function invite(email: string, name?: string): Promise<string> {
  const g = await group();
  const limit = Number(process.env.ONYX_TESTFLIGHT_LIMIT || 100);
  const members = await api("GET", `/betaGroups/${g.id}/betaTesters?limit=200&fields[betaTesters]=email`);
  if (members.status !== 200) fail("counting the group's testers", members);
  const emails = members.data.data.map((x: any) => String(x.attributes?.email ?? "").toLowerCase());
  if (emails.includes(email.toLowerCase())) return `already in TestFlight group "${g.name}"`;
  if (emails.length >= limit) throw new Error(`TestFlight group "${g.name}" is full (${emails.length} of ${limit}); raise ONYX_TESTFLIGHT_LIMIT to add more`);
  const [firstName, ...rest] = (name ?? "").trim().split(/\s+/);
  const created = await api("POST", "/betaTesters", {
    data: {
      type: "betaTesters",
      attributes: { email, ...(firstName ? { firstName } : {}), ...(rest.length ? { lastName: rest.join(" ") } : {}) },
      relationships: { betaGroups: { data: [{ type: "betaGroups", id: g.id }] } },
    },
  });
  if (created.status === 201) return `invited to TestFlight group "${g.name}"`;
  if (created.status !== 409) fail("adding the TestFlight tester", created);
  const found = await api("GET", `/betaTesters?filter[email]=${encodeURIComponent(email)}&limit=1`);
  const id = found.data?.data?.[0]?.id;
  if (!id) fail("adding the TestFlight tester", created);
  const added = await api("POST", `/betaGroups/${g.id}/relationships/betaTesters`, { data: [{ type: "betaTesters", id }] });
  if (added.status !== 204) fail("adding them to the group", added);
  return `already a TestFlight tester; added to group "${g.name}"`;
}

/** Takes `email` off TestFlight for Onyx (when someone asks to be forgotten). */
export async function remove(email: string): Promise<string> {
  const found = await api("GET", `/betaTesters?filter[email]=${encodeURIComponent(email)}&limit=1`);
  const id = found.data?.data?.[0]?.id;
  if (!id) return "not a TestFlight tester";
  const g = await group();
  const r = await api("DELETE", `/betaGroups/${g.id}/relationships/betaTesters`, { data: [{ type: "betaTesters", id }] });
  if (r.status !== 204) fail("removing them from the group", r);
  return `removed from TestFlight group "${g.name}"`;
}

/** What a tester in the group can install: the group's builds and their beta review state. */
export async function status() {
  const g = await group();
  const link = await api("GET", `/betaGroups/${g.id}?fields[betaGroups]=publicLinkEnabled,publicLink`);
  const builds = await api("GET", `/builds?filter[betaGroups]=${g.id}&sort=-uploadedDate&limit=5&fields[builds]=version,uploadedDate,expired,buildBetaDetail&include=buildBetaDetail`);
  if (builds.status !== 200) fail("listing the group's builds", builds);
  const details = new Map((builds.data.included ?? []).map((d: any) => [d.id, d.attributes]));
  const rows = builds.data.data.map((b: any) => {
    const d: any = details.get(b.relationships?.buildBetaDetail?.data?.id) ?? {};
    return `${b.attributes.version}  ${b.attributes.uploadedDate.slice(0, 10)}  ${d.externalBuildState ?? "?"}${b.attributes.expired ? "  (expired)" : ""}`;
  });
  return { group: g.name, internal: g.internal, builds: rows, publicLink: link.data?.data?.attributes?.publicLinkEnabled ? link.data.data.attributes.publicLink : null };
}
