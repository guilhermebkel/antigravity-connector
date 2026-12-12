# 0020. Performance and SEO checks for the landing page, with self-hosted fonts

Status: accepted (2026-12-12).

## Context

The landing page in `site/` (ADR 0011) is the only public page of the project. Nothing checked its speed, its metadata or its structured data, and it loaded its fonts from a Google host. The owner's other static sites (ultimate-nostalgia-online, personal-website) already gate their pages with Lighthouse, size budgets and metadata checks; this repository had none of them.

## Decision

- The `ci.yml` workflow runs `pnpm perf` in a `perf` job. The job serves `site/` directly, because the page has no build step. Lighthouse runs on `/` for the mobile and the desktop profile, three runs each, and the median must meet performance at least 0.9, accessibility at 1, best practices and SEO at least 0.95, and on mobile LCP at most 2000 ms, CLS at most 0.02 and TBT at most 300 ms.
- `pnpm check:budgets` caps the gzip size of the home page's HTML, CSS, JavaScript and images, and requires each `@font-face` to load woff2 first, with a `unicode-range` and a `font-display`.
- `pnpm check:seo` and `pnpm check:landmarks` check the metadata, the JSON-LD, the sitemap, `robots.txt`, `llms.txt`, the static text, the skip link and the landmarks. They read `site/` with no build. The rules are in `docs/seo-standards.md`.
- The fonts are the latin subset of Geist and Geist Mono, copied from the fontsource packages into `site/fonts/` with their OFL license. The page no longer loads anything from Google Fonts.
- `robots.txt` allows every search and AI crawler listed in `scripts/check-seo.mjs`. Nothing is blocked.
- `pnpm check` runs these checks; the `quality` job of CI runs the two text checks and the budget check, and the `perf` job runs Lighthouse.

## Consequences

- The development dependencies gain `lighthouse`, `chrome-launcher`, `playwright` (for the Chromium that Lighthouse drives) and `jsdom` (to read the HTML in the checks). They are not part of the server or the image.
- A page change that makes Lighthouse or a budget fail stops the pull request; the fix is in the page. Raising a threshold or a ceiling needs a reason in the pull request.
- Fonts are updated by hand from the fontsource package, not by a dependency.
- The `llms.txt` links are pages of the site only, so the file points to the landing page sections and not to the repository.
