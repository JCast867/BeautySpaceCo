import { expect, test } from "vitest";

import {
	bookingLinks,
	siteOrigin,
	siteUrl,
	studioAddress,
} from "../config/site.ts";
import { pathIn } from "../locales/alternates.ts";
import { siteFiles } from "../prerender/siteFiles.ts";
import { htmlPages } from "../routes/htmlPages.ts";

const files = new Map(siteFiles().map(({ file, text }) => [file, text]));
const robots = files.get("robots.txt") ?? "";
const sitemap = files.get("sitemap.xml") ?? "";
const llms = files.get("llms.txt") ?? "";

type SitemapEntry = {
	loc: string;
	/** The page's address in each language, keyed by hreflang. */
	alternates: Record<string, string>;
};

/** The <url> entries in the sitemap. */
function sitemapEntries(): SitemapEntry[] {
	return Array.from(
		sitemap.matchAll(/<url>(.*?)<\/url>/gsu),
		([, entry = ""]) => ({
			loc: /<loc>([^<]*)<\/loc>/u.exec(entry)?.[1] ?? "",
			alternates: Object.fromEntries(
				Array.from(
					entry.matchAll(/hreflang="([^"]*)" href="([^"]*)"/gu),
					([, language = "", href = ""]): [string, string] => [
						language,
						href,
					],
				),
			),
		}),
	);
}

function byLoc(a: SitemapEntry, b: SitemapEntry) {
	return a.loc.localeCompare(b.loc);
}

/** Every address in a text. */
function urlsIn(text: string) {
	return Array.from(text.matchAll(/https?:\/\/[^\s<>")\]]+/gu), ([url]) =>
		url.replace(/[.,]$/u, ""),
	);
}

test("the build writes robots.txt, sitemap.xml and llms.txt", () => {
	expect([...files.keys()]).toEqual([
		"robots.txt",
		"sitemap.xml",
		"llms.txt",
	]);
});

test("robots.txt keeps AI training crawlers out and points to the sitemap", () => {
	expect(robots).toMatch(
		/User-agent: GPTBot\n(?:User-agent: .+\n)*Disallow: \/\n/u,
	);
	expect(robots).toContain(`Sitemap: ${siteOrigin}/sitemap.xml\n`);
});

// Search engines find pages through the sitemap, so it lists exactly the
// site's pages, at their full addresses, each with its English and Spanish
// versions.
test("sitemap.xml lists every page with its English and Spanish versions", () => {
	expect(sitemapEntries().toSorted(byLoc)).toEqual(
		htmlPages
			.filter(({ status }) => status === 200)
			.map(({ path }) => ({
				loc: siteUrl(path),
				alternates: {
					en: siteUrl(pathIn("en", path)),
					es: siteUrl(pathIn("es", path)),
					"x-default": siteUrl(pathIn("en", path)),
				},
			}))
			.toSorted(byLoc),
	);
});

// One setting holds the site's address. The booking links point to
// Square, and the sitemap's namespaces aren't links, so those aside,
// every address in the three files is on the site.
test("every address of the site's own uses siteOrigin", () => {
	const external = new Set<string>([
		...Object.values(bookingLinks),
		"http://www.sitemaps.org/schemas/sitemap/0.9",
		"http://www.w3.org/1999/xhtml",
	]);
	const own = [robots, sitemap, llms]
		.flatMap(urlsIn)
		.filter((url) => !external.has(url));
	expect(own.length).toBeGreaterThan(0);
	for (const url of own) {
		expect(url.startsWith(`${siteOrigin}/`)).toBe(true);
	}
});

test("llms.txt gives the studio's address and both booking sites", () => {
	expect(llms).toContain(
		`${studioAddress.street}, ${studioAddress.suite}, ${studioAddress.town}`,
	);
	expect(llms).toContain(`Bare Skin Co at ${bookingLinks.bareSkinCo}`);
	expect(llms).toContain(
		`Cherry Glow Studio at ${bookingLinks.cherryGlowStudio}`,
	);
});
