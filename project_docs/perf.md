# Performance (P7b)

Lighthouse 12, mobile preset (simulated slow 4G, 4× CPU), headless Chromium 1234 (Playwright cache), against `next build && next start` (storefront :3112, backend `medusa develop` :9112, seed-demo data, local WSL2 machine). Each page ran 3 times; the table shows the **median** (Perf runs in brackets). Recorded 2026-11-30 on the merged branch (P7a included: Next 16.4.6, CSP + security headers).

| Page | Lang | Perf | A11y | Best pr. | SEO | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|---|
| Home `/` | en | 97 [97, 97, 99] | 100 | 100 | 100 | 0.9 s | 2.6 s | 60 ms | 0 |
| Search `/search` | en | 97 [97, 97, 99] | 100 | 100 | 100 | 0.9 s | 2.6 s | 30 ms | 0 |
| Category `/c/carpets-rugs` | en | 98 [98, 93, 98] | 100 | 100 | 100 | 0.9 s | 2.3 s | 80 ms | 0 |
| Product `/p/…kilim…` | en | 95 [95, 99, 95] | 100 | 100 | 100 | 1.1 s | 2.9 s | 40 ms | 0 |
| Home | ar | 94 [92, 94, 96] | 100 | 100 | 100 | 1.5 s | 3.1 s | 40 ms | 0.02 |
| Search | ar | 96 [93, 96, 96] | 100 | 100 | 100 | 1.5 s | 2.6 s | 30 ms | 0 |
| Category | ar | 94 [94, 92, 97] | 100 | 100 | 100 | 1.5 s | 3.0 s | 50 ms | 0 |
| Product | ar | 93 [93, 96, 87] | 100 | 100 | 100 | 1.7 s | 3.1 s | 80 ms | 0 |

Single runs vary by about ±5 on this machine; the one sub-90 run (product/ar 87) was a TBT spike. On P7b alone (2026-11-28, pre-merge) the medians were 92–98 with the same A11y/BP/SEO. Re-measure on staging hardware before launch.

Before P7b, the same pages scored Perf 87–94, A11y 98–99, BP 96 and SEO 100.

## What changed

- **Fonts** (`packages/ui/src/fonts.ts`). Only Plex Sans Latin is preloaded; it's one variable file of about 40 KB. Plex Arabic and Mono now use `preload: false` and load through unicode-range, so `/en` pages never fetch Arabic.
- **Arabic weights.** Arabic now ships 400 + 600 only. Arabic `font-medium` renders at 400. This is a deliberate deviation from "same weights" in `design-system/README.md`: three weights held `/ar` at 87–92.
- **Arabic font stack.** `/ar` pages now use `--font-sans` (Plex Sans first). Plex Arabic's Latin glyphs are Plex Sans, so this saves 3 extra Latin-range font files per AR page.
- **LCP images.** The first 2 product tiles load eager with `fetchpriority=high` (`ProductCard eager`). The product gallery and vendor banner use `preload` + `fetchPriority="high"` (Next 16 deprecates `priority`).
- **Small fixes.**
  - Added a favicon (`app/icon.svg`); the `/favicon.ico` 404 was what cost Best Practices.
  - The buying-mode toggle no longer puts `role="group"` on a `<form>` (aria-allowed-role).
  - The category product count is now an `h2` (heading-order).
  - Glass-card help text uses `--glass-ink-muted` (it had a 2.5:1 contrast).
- **Backend.** Anonymous `GET /store/products*`, `/store/product-categories*` and `/store/vendors/*` send `Cache-Control: public, max-age=60, stale-while-revalidate=300`.
- **Images via CDN.** Set `IMAGE_REMOTE_PATTERNS` (a comma list of URL patterns for `next/image`), plus `IMAGE_UNOPTIMIZED=1` when the CDN already resizes.

## Re-run

```bash
npm i --no-save --registry=https://registry.yarnpkg.com lighthouse@12   # in a scratch dir
CHROME_PATH=~/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome \
  npx lighthouse http://localhost:3112/ar/search --chrome-flags="--headless=new --no-sandbox" --output=json --output-path=x.json
```

## P8 blog post (2026-11-30)

Same setup (storefront `next start` :3114, backend `medusa develop` :9114), one published post with a cover image, a table and a list. 3 runs each, median shown.

| Page | Lang | Perf | A11y | Best pr. | SEO | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|---|
| Post `/blog/kilim-sourcing-…` | en | 95 [95, 95, 99] | 100 | 100 | 100 | 1.1 s | 2.9 s | 40 ms | 0 |
| Post | ar | 92 [92, 92, 93] | 100 | 100 | 100 | 1.7 s | 3.2 s | 30 ms | 0.002 |
