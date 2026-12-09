// The files crawlers read: robots.txt, sitemap.xml and llms.txt. The
// build writes them, so every address in them comes from siteOrigin and
// the sitemap always lists exactly the site's pages.
import { bookingLinks, siteUrl, studioAddress } from "../config/site.ts";
import { waxerKeys, waxerPath, waxers } from "../config/waxers.ts";
import { pathIn } from "../locales/alternates.ts";
import { homePaths, languages } from "../locales/language.ts";
import { htmlPages } from "../routes/htmlPages.ts";

export type SiteFile = { file: string; text: string };

const robots = `# -- Blocking AI training models --
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: meta-externalagent
User-agent: CCBot
User-agent: Bytespider
User-agent: Amazonbot
Disallow: /

# -- Everything else is okay --
User-agent: *
Allow: /

Sitemap: ${siteUrl("/sitemap.xml")}
`;

/** Each page, English first, beside its Spanish version. */
const sitemapPaths = htmlPages
	.filter((page) => page.status === 200 && page.language === "en")
	.flatMap((page) =>
		languages.map((language) => pathIn(language, page.path)),
	);

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${sitemapPaths
	.map(
		(path) => `\t<url>
\t\t<loc>${siteUrl(path)}</loc>
\t\t<xhtml:link rel="alternate" hreflang="en" href="${siteUrl(pathIn("en", path))}" />
\t\t<xhtml:link rel="alternate" hreflang="es" href="${siteUrl(pathIn("es", path))}" />
\t\t<xhtml:link rel="alternate" hreflang="x-default" href="${siteUrl(pathIn("en", path))}" />
\t</url>
`,
	)
	.join("")}</urlset>
`;

const address = [
	studioAddress.street,
	studioAddress.suite,
	studioAddress.town,
].join(", ");

const studioPages = waxerKeys
	.map((key) => {
		const { studio, name } = waxers[key];
		const spanish = waxerPath(key, "es");
		return `- [${studio}](${siteUrl(waxerPath(key, "en"))}): ${name}'s own page, with how to book with her and where to find the studio. In Spanish at [${spanish}](${siteUrl(spanish)}).`;
	})
	.join("\n");

const llms = `# Beauty Space Co

> Beauty Space Co is a shared space for two licensed estheticians, Bare Skin Co and Cherry Glow Studio, offering professional waxing and brow services in East and West Dundee, Illinois. Se habla español.

- Services: Brazilian, underarms, brow wax + tint, full arm, full legs, and full body waxing.
- Studios: Bare Skin Co, run by Giselle, and Cherry Glow Studio, run by Estefania. The two estheticians work out of the same space.
- Address: ${address}. By appointment only.
- Booking: Bare Skin Co at ${bookingLinks.bareSkinCo} and Cherry Glow Studio at ${bookingLinks.cherryGlowStudio}.
- Service area: East and West Dundee, Illinois.
- Languages: English and Spanish.
- What they focus on: clean and safe practices, a comfortable and welcoming space, and quality results that last. Having two professionals means more flexibility for clients.

## Pages

- [Home](${siteUrl(homePaths.en)}): Services, an introduction to the two estheticians, and why to choose them.
- [Inicio (Spanish)](${siteUrl(homePaths.es)}): The same page in Spanish.
${studioPages}
`;

export function siteFiles(): SiteFile[] {
	return [
		{ file: "robots.txt", text: robots },
		{ file: "sitemap.xml", text: sitemap },
		{ file: "llms.txt", text: llms },
	];
}
