# SEO and GEO standards for the landing page

The landing page is the static folder `site/` (ADR 0011). It is read by search engines and by AI assistants, so its HTML, its sitemap, its robots file and its `llms.txt` follow the rules below. `pnpm check:seo`, `pnpm check:landmarks` and `pnpm check:budgets` enforce them; a rule that a check cannot enforce is listed as a review item.

## Head and metadata

- One `h1`, and `<html lang>` set.
- `title` 10 to 65 characters; `meta description` 70 to 175 characters.
- `link rel="canonical"` and `og:url` are equal, absolute, and on the domain in `site/CNAME`.
- No `noindex` on the page.
- Open Graph (`og:type`, `og:site_name`, `og:url`, `og:title`, `og:description`, `og:image`, its width, height and alt, `og:locale`) and Twitter card (`twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`) are complete.
- `og:image` is a PNG of 1200 by 630 pixels in `site/`.

## Structured data

- One JSON-LD graph. Every `@id` is unique. `WebSite`, `Person` and `SoftwareApplication` link to each other by `@id`.
- A `FAQPage` only with questions that the visible text also shows. An answer that only the markup has is not shown to a visitor.

## Text that machines read

- The main text is in the static HTML, not written by a script; `check:seo` requires at least 300 characters in `main`.
- Facts a reader can verify: names, versions, commands and limits as they are in the code.
- Show the date the page was last updated, in the footer and in `dateModified`.

## Crawlers, sitemap and llms.txt

- `robots.txt` allows search engines and AI crawlers. Nothing is blocked on purpose; the list of crawlers is in `scripts/check-seo.mjs`. A change to that decision needs an ADR.
- `robots.txt` has a `Sitemap:` line, and `sitemap.xml` lists every page on the domain.
- `llms.txt` starts with its H1 title, and every link in it is a page of the site that exists.
- No text is hidden only for AI assistants.

## Links, landmarks and fonts

- A `target="_blank"` link has `rel="noopener"`.
- The first focusable element is a skip link to `#main`; there is one `main`, one `header` and one `footer`; every `section` is named through `aria-labelledby`; every image has `alt`.
- Fonts are self-hosted woff2 files in `site/fonts/` (latin subset, `unicode-range`, `font-display`), and the page makes no request to a font host (ADR 0020).

## Budgets and Lighthouse

- `pnpm check:budgets` keeps the gzip size of the home page's HTML, CSS, JavaScript and images under the ceilings in `scripts/check-budgets.mjs`. A ceiling goes up only with a reason in the pull request.
- `pnpm perf` runs Lighthouse on `/` for the mobile and the desktop profile, three runs each, and checks the median against the thresholds in `scripts/perf.mjs`. A failing result is fixed in the page, not by lowering a threshold.
