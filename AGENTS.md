# Beauty Space Co

Beauty Space Co is a bilingual marketing site for Bare Skin Co and Cherry Glow
Studio, two estheticians offering waxing and brow services in the Dundee,
Illinois area. It is built with React, TypeScript, Vite, React Router, and
Tailwind CSS 4. The build writes every page as finished HTML, and React then
takes over (hydrates) that HTML in the browser. Each studio books on its own
Square site, and social links point to external sites.

## Project map

- `src/routes/routes.ts` defines the shared English and Spanish routes. The
  home pages are `/` and `/es`. `src/routes/htmlPages.ts` lists the HTML files
  the build writes, including the English and Spanish not-found pages.
- The inline script in `index.html`'s head decides, before anything draws,
  whether to send `/` (also `//` and `/index.html`) to `/es`: a saved choice,
  otherwise a once-per-tab check of the browser's language, and only for visits
  from outside the site. It saves a choice when a page opens from a page of the
  site in the other language, judged by that page's address. So a page served at
  a spelling of its address that reads as the other language, like
  `/es%2Fbare-skin`, first takes its canonical address. Only the language links
  (`LanguageLink`), which the build knows by their `data-language-link` marker,
  may lead to the other language, and the site must keep sending its full
  address as the referrer within the site, so don't add a `Referrer-Policy` that
  strips it.
- `src/locales/en.json` and `src/locales/es.json` hold visitor-facing copy.
  Update both when changing copy, including accessible labels; a unit test
  checks that they have the same keys. Keep route changes in sync with
  localized navigation.
- `src/pages/` contains the home, waxer, and not-found pages. Each names itself
  with `PageMeta` (title, description, canonical, and link-preview tags) or,
  on the not-found page, its own title, description and `noindex`. Shared
  layout and sections live in `src/components/`, site links in
  `src/config/site.ts`, the waxers in `src/config/waxers.ts`, and theme tokens
  in `src/index.css`. Reuse the existing Tailwind tokens and preserve keyboard
  navigation, visible focus, and reduced-motion behavior in UI edits.
- `siteOrigin` in `src/config/site.ts` is the site's only copy of its address.
  The build generates `robots.txt`, `sitemap.xml`, and `llms.txt` from it
  (`src/prerender/siteFiles.ts`), so `pnpm dev` doesn't serve those three.
- `src/assets/` holds imported images that Vite fingerprints, including the
  1200 by 630 link-preview images that `scripts/shareImages.mts` makes.
  `public/` holds files served at stable URLs, like the favicon and
  `apple-touch-icon.png`.
- A waxer's page never names the other studio or waxer, even in hidden menus:
  the build check and `src/tests/equalBilling.test.mts` enforce it in the HTML,
  read as a phone and a wide screen lay it out, and
  `src/tests/a11y/billing.spec.mts` in each screen size's rendered text.
  Wherever both studios appear, Bare Skin Co comes first.

## Prerendering and hydration

- `pnpm run build` runs `tsc -b`, then one `vite build` that makes the browser
  bundle and a server bundle of `src/entryServer.tsx` in `dist-ssr/` from a
  single reading of `vite.config.ts`, so both get the same `__BUILD_YEAR__`,
  then `scripts/prerender.mts`, which fills Vite's `dist/index.html` with each
  page and checks it. The checks in `src/prerender/html.ts` read each page as a
  browser builds it, with parse5 (the HTML standard's parsing rules), with
  scripts on and off. A page with a problem, a relative link, or a link to a
  file or page the build doesn't write stops the build.
- Netlify also serves a page at spellings of its address that the router reads
  as another page, like `/es//bare-skin` or `/bare-skin.html`. Before React
  starts, `main.tsx` reads the address the way Netlify does
  (`src/routes/netlifyPath.ts`, which the preview shares) and switches to an
  address where the router draws the page the server sent (`startAddress` in
  `src/routes/htmlPages.ts`). If the server sent a not-found page where the
  router draws a real page, React draws that page instead, under the 404
  status.
- The browser has to draw exactly the HTML the build wrote, or React keeps
  the wrong markup without saying so. When rendering, never read anything
  browser-only, time-based, or random (`window`, storage, `Date`,
  `Math.random`); the footer's year comes from `__BUILD_YEAR__`. Don't make
  routes lazy. `src/tests/prerender.test.mts` compares the two renders for many
  addresses.
- `index.html` keeps its `<!--app-head-->` and `<!--app-html-->` markers, has
  no `<title>`, and closes its head with `</head>`, which the build's check for
  a head that ends early relies on. The language script stays after
  `<!--app-head-->`, because it reads the page's canonical link. A
  Content-Security-Policy, if one is ever added, needs the inline script's
  hash.

## Local workflow

- Use the Node version in `.nvmrc` and the pnpm version in `package.json`.
  Install from the existing lockfile with `pnpm install --frozen-lockfile`.
- Use `pnpm dev` for development and `pnpm run build` to produce `dist/`.
  `pnpm dev` draws pages in the browser only, so check prerendering with a
  build and `pnpm preview`, which answers like Netlify
  (`scripts/netlifyPreview.mts`, checked by
  `src/tests/netlifyPreview.test.mts`).
- Run `pnpm check` for type checking, Oxlint, Oxfmt, and Vitest. For a focused
  test, run `pnpm test <test-file>`. Follow `.oxlintrc.json` and `.oxfmtrc.json`
  for linting and formatting, including TOML formatting.
- Run `pnpm test:a11y` for UI changes that affect accessibility. The Playwright
  suite runs the full build, then exercises it in Chromium and WebKit, plus
  once with JavaScript off. Free port 4173 first, because an existing server
  there is reused, and stop any other `vite preview` of this project: Vite
  refuses to start a second one, on any port. Set `BASE_URL` to a Deploy
  Preview's address to run it against Netlify instead. Install the browsers with
  `pnpm exec playwright install chromium webkit` if needed.

## Netlify

- `netlify.toml` runs `pnpm test && pnpm run build` and publishes `dist/`, so a
  failing unit test stops the deploy. Keep the quoted `"$schema"` key at the
  top.
- `/es` and the four studio pages each have a `200` rule to their own `.html`
  file. `/` is `index.html` itself, and the not-found pages have the forced
  `404` rules below. The order matters: the forced `301` rules for other casings
  of `/es` first, then the page rules, then the forced `404` rules for `/404`
  and `/es/404`, then the forced `301` rules that send `/404.html` and
  `/es/404.html` to those addresses, then `/es/*` and finally `/*`, which serve
  the not-found page in each language with a real `404` status.
  `src/tests/notFound.test.mts` checks the rules against
  `src/routes/htmlPages.ts`.
- The `/assets/*` rule gives fingerprinted assets a one-year immutable browser
  cache. Keep stable URLs, including HTML, outside that rule. The `/*` rule
  sets security headers and also matches `/assets/*`, so it must never set
  `Cache-Control`. Use a Netlify Deploy Preview to verify Netlify-specific
  status codes and response headers.

## Netlify tools for coding agents

- Before changing Netlify behavior, read the relevant `SKILL.md` in
  [`.agents/skills/`](.agents/skills/). Open the file directly if your agent
  does not discover skills from that directory.
- Start with [netlify-config](.agents/skills/netlify-config/SKILL.md) for
  `netlify.toml`, redirects, headers, and plugins,
  [netlify-deploy](.agents/skills/netlify-deploy/SKILL.md) for deploys and
  previews, [netlify-frameworks](.agents/skills/netlify-frameworks/SKILL.md)
  for Vite integration, and
  [netlify-caching](.agents/skills/netlify-caching/SKILL.md) for caching.
- Use the Netlify MCP server for live project and deploy information when your
  client has an authorized connection. Codex's project entry is in
  [`.codex/config.toml`](.codex/config.toml). Other clients can connect to the
  same endpoint at `https://mcp.netlify.com/mcp`. If MCP is unavailable, use
  the Netlify CLI where authenticated and consult the
  [official Netlify docs](https://docs.netlify.com/llms.txt) for platform behavior.
