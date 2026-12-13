# Onyx website

The website for Onyx, the podcast player built around clips.

- **Live:** https://onyxpod.app (Cloudflare Pages project `onyxpodcast`, also at https://onyxpodcast.pages.dev: the pages plus the beta sign-up). Domain attached 2026-12-06.
- **Also:** https://orangeflow95.github.io/onyx-site/ (GitHub Pages, from this repo's top folder). App Store Connect's
  privacy, support and marketing links point here, so `privacy.html` and `support.html` keep these names. The sign-up
  form on this copy posts to the Cloudflare address (`SITE_ORIGINS` in `cloudflare/wrangler.toml` allows it).
- **Kept Gems** (https://keptgems.app) has one sign-up form for Onyx, Beryl and Jade that posts to this site's
  `/api/signup` too; its origins are in `SITE_ORIGINS` as well.

Plain HTML, CSS and JavaScript. No web fonts, cookies, analytics or trackers. Links are relative so both copies work.

| File | What |
|---|---|
| `index.html`, `home.css`, `home.js` | The product page: a playing waveform you can clip, scroll-pinned phone, searchable transcript, Markdown note |
| `testers.html`, `signup.js` | Beta sign-up (posts to `/api/signup`) |
| `privacy.html`, `support.html`, `404.html` | Policy, help, not found |
| `style.css` | Shared look: near-black, Onyx's amber `#F5A30F` |
| `img/` | App icon sizes; screenshots from the Onyx repo's `scripts/app-store-media.sh screenshots dark` (`AppStore/raw/dark`) (JPEG, 1100 px tall) |
| `cloudflare/` | The sign-up server: Pages Functions (`functions/api/signup.ts`, `functions/api/admin/[[path]].ts`), KV for sign-ups, deploy and admin scripts |

**Keep the claims true to the app**, and **keep the privacy policy true**: if the app or the sign-up starts collecting or
sending anything new, update `privacy.html` in the same change.

## Deploy

```
cd cloudflare && npm install   # once
./scripts/deploy.sh            # creates what's missing (KV, project, secrets in .prod.vars), copies the site to dist/, deploys
```

Needs `npx wrangler login`. `.prod.vars` (gitignored) holds `ADMIN_TOKEN` and `IP_SALT`.

## Beta sign-ups

```
cd cloudflare
npm run admin -- signups              # who's waiting
npm run admin -- invite <u_id|email>  # adds them to TestFlight group "Testers" (up to 50); Apple emails the invite
npm run admin -- decline <u_id|email>
npm run admin -- forget <u_id|email>  # deletes the sign-up and takes them off TestFlight
npm run admin -- testflight-status    # builds testers can install
```

TestFlight steps use the App Store Connect key from `../onyx/Config/AppStoreConnect.env` on this Mac only.

**Automatic invites (2026-12-09, the user's choice):** the Mac mini invites every sign-up within about 15 minutes, up to 50 testers in the group (`../gem-feedback/mini/beta_invites.py`, README there). The admin commands still work by hand. If `deploy.sh` makes a new ADMIN_TOKEN, update it in the mini's `~/.gem-feedback/invites.env`.
