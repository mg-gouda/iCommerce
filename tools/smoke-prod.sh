#!/usr/bin/env bash
# Production smoke: build, start backend (.medusa/server) + storefront + vendor with NODE_ENV=production,
# curl the key pages, check the admin session cookie over http, stop everything.
# Ports: BACKEND_PORT (9000) STOREFRONT_PORT (3000) VENDOR_PORT (3001). SKIP_BUILD=1 reuses the last build.
# Next apps call the backend at NEXT_PUBLIC_MEDUSA_BACKEND_URL from their .env.local: keep it on BACKEND_PORT.
set -euo pipefail
cd "$(dirname "$0")/.."
B=${BACKEND_PORT:-9000} S=${STOREFRONT_PORT:-3000} V=${VENDOR_PORT:-3001}
LOG=${TMPDIR:-/tmp}/icommerce-smoke
mkdir -p "$LOG"

[ -n "${SKIP_BUILD:-}" ] || pnpm -s turbo run build
# medusa start loads .env from its cwd.
[ -f apps/backend/.env ] && cp apps/backend/.env apps/backend/.medusa/server/.env

for p in "$B" "$S" "$V"; do
  if curl -s -m 2 -o /dev/null "http://localhost:$p"; then echo "FAIL port $p already in use"; exit 1; fi
done

export NODE_ENV=production
# ponytail: local smoke runs over plain http → session cookie can't be Secure. Never set this in staging/prod.
export COOKIE_SECURE=false
pids=()
trap 'for p in "${pids[@]}"; do kill -- "-$p" 2>/dev/null || true; done' EXIT
run() { local name=$1; shift; setsid "$@" > "$LOG/$name.log" 2>&1 & pids+=($!); }
run backend bash -c "cd apps/backend/.medusa/server && PORT=$B exec npx medusa start"
run storefront pnpm --dir apps/storefront exec next start -p "$S"
run vendor pnpm --dir apps/vendor exec next start -p "$V"

wait_up() { for _ in $(seq 90); do curl -sf -m 3 -o /dev/null "$1" && return; sleep 2; done; echo "FAIL not up: $1 (logs: $LOG)"; exit 1; }
wait_up "http://localhost:$B/health"
wait_up "http://localhost:$S/en"
wait_up "http://localhost:$V/en/login"

fail=0
check() { # url [expected status]
  local code; code=$(curl -s -m 30 -o /dev/null -w '%{http_code}' "$1")
  if [ "$code" = "${2:-200}" ]; then echo "ok   $code $1"; else echo "FAIL $code $1 (want ${2:-200})"; fail=1; fi
}
check "http://localhost:$B/health"
check "http://localhost:$B/app"
check "http://localhost:$B/admin/vendors" 401
check "http://localhost:$B/admin/audit-events" 401
for p in /en /ar /en/search /ar/cart /en/login; do check "http://localhost:$S$p"; done
for p in /en/login /ar/login /en/signup; do check "http://localhost:$V$p"; done

for u in "http://localhost:$S/en" "http://localhost:$V/en/login"; do
  h=$(curl -sI -m 30 "$u")
  for k in content-security-policy x-content-type-options referrer-policy permissions-policy strict-transport-security; do
    if grep -qi "^$k:" <<<"$h"; then echo "ok   header $k $u"; else echo "FAIL header $k missing $u"; fail=1; fi
  done
  if grep -qi "^content-security-policy:.*unsafe-eval" <<<"$h"; then echo "FAIL unsafe-eval in prod CSP $u"; fail=1; fi
done

# Custom admin pages are compiled into the admin bundle (SPA: every /app/* path returns index.html).
ADMIN=apps/backend/.medusa/server/public/admin
for r in companies invoices vendors rfqs sales-org reports conversations audit-log; do
  if grep -qs "path:\"/$r\"" "$ADMIN"/assets/*.js; then echo "ok   admin route /app/$r"; else echo "FAIL admin route /app/$r missing from bundle"; fail=1; fi
done

# Admin session cookie must be set over http with COOKIE_SECURE=false (ADMIN_EMAIL/ADMIN_PASSWORD = an admin user).
if [ -n "${ADMIN_EMAIL:-}" ]; then
  t=$(curl -s "http://localhost:$B/auth/user/emailpass" -H 'content-type: application/json' \
    -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" | node -pe 'JSON.parse(require("fs").readFileSync(0)).token ?? ""')
  if curl -s -i -X POST "http://localhost:$B/auth/session" -H "authorization: Bearer $t" | grep -qi '^set-cookie: connect.sid'; then
    echo "ok   admin session cookie over http"
  else echo "FAIL admin session cookie not set"; fail=1; fi
fi

[ $fail = 0 ] && echo "smoke:prod passed" || { echo "smoke:prod FAILED (logs: $LOG)"; exit 1; }
