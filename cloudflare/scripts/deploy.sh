#!/bin/bash
# Puts Onyx's website and beta sign-up live on Cloudflare Pages: https://onyxpod.app
# Safe to run again: it creates only what's missing, then deploys.
# Sign-in: npx wrangler login (opens the browser on this Mac).
set -euo pipefail
cd "$(dirname "$0")/.."
SITE="$(cd .. && pwd)"
W="npx wrangler"
PROJECT=onyxpodcast

$W whoami >/dev/null 2>&1 || { echo "Not signed in to Cloudflare. Run: npx wrangler login"; exit 1; }

# Sign-ups (KV)
if grep -q 'REPLACE_WITH_KV_ID' wrangler.toml; then
  id=$($W kv namespace create onyx-signups 2>&1 | grep -oE '[0-9a-f]{32}' | head -1)
  [ -n "$id" ] || { echo "Couldn't create the KV namespace"; exit 1; }
  sed -i '' "s/REPLACE_WITH_KV_ID/$id/" wrangler.toml
  echo "KV namespace: $id"
fi

# The Pages project
$W pages project list 2>/dev/null | grep -q " $PROJECT " || $W pages project create $PROJECT --production-branch main

# Secrets: made here once, kept in .prod.vars (gitignored), uploaded each time.
if [ ! -f .prod.vars ]; then
  ( umask 077
    { echo "ADMIN_TOKEN=$(openssl rand -hex 24)"; echo "IP_SALT=$(openssl rand -hex 32)"; } > .prod.vars )
fi
$W pages secret bulk .prod.vars --project-name $PROJECT >/dev/null

# The site: the repo's top folder, minus this folder and anything that isn't the website.
rm -rf dist && mkdir dist
rsync -a --exclude cloudflare --exclude '.*' --exclude README.md --exclude CLAUDE.md "$SITE/" dist/
# A version on the CSS/JS links, so browsers never mix a new page with an old cached stylesheet (2026-12-06).
V=$(date +%Y%m%d%H%M%S)
sed -i '' -E "s/(href|src)=\"([A-Za-z0-9_-]+\.(css|js))\"/\1=\"\2?v=$V\"/g" dist/*.html
$W pages deploy dist --project-name $PROJECT --branch main --commit-dirty=true

echo
echo "Live at https://onyxpod.app (and https://$PROJECT.pages.dev)"
