import { expect, test } from "@playwright/test";

import { siteOrigin } from "../../config/site.ts";
import {
	canonicalLinks,
	crawlersSkipping,
	otherStudioOn,
	serveFontsFromCacheInEachTest,
	sitePages,
} from "./pages.mts";

// These run with JavaScript off (the prerendered-html project in
// playwright.config.ts), so each page is exactly the HTML the build wrote:
// what crawlers, link previews and a visitor on a slow phone get first.

// A page's load waits for its fonts' stylesheet.
serveFontsFromCacheInEachTest();

const squareSites = {
	bareSkin: "https://thebareskinco.square.site/",
	cherryGlow: "https://cherry-glow-studio.square.site/",
};

/** The Square sites a page links: her own on her page, both elsewhere. */
function bookingOn(path: string) {
	if (path.endsWith("/bare-skin")) {
		return [squareSites.bareSkin];
	}
	if (path.endsWith("/cherry-glow")) {
		return [squareSites.cherryGlow];
	}
	return [squareSites.bareSkin, squareSites.cherryGlow];
}

/** Where the header's main navigation leads: this page's sections, or the home page's. */
function navigationOn(kind: string, language: string) {
	if (kind === "home") {
		return ["#", "#services", "#about"];
	}
	const home = language === "es" ? "/es" : "/";
	return [home, `${home}#services`, `${home}#about`];
}

for (const {
	name,
	path,
	kind,
	status,
	language,
	title,
	description,
	canonical,
} of sitePages) {
	test.describe(name, () => {
		test("arrives whole, before any script runs", async ({ page }) => {
			const response = await page.goto(path);
			expect(response?.status()).toBe(status);
			const html = String(await response?.text());

			await expect(page.locator("html")).toHaveAttribute(
				"lang",
				language,
			);
			await expect(page.locator("head > title")).toHaveCount(1);
			await expect(page).toHaveTitle(title);
			await expect(
				page.locator('head > meta[name="description"]'),
			).toHaveAttribute("content", description);
			await expect(page.locator("h1")).toHaveCount(1);
			expect(
				await page
					.getByRole("banner")
					.locator("nav")
					.first()
					.locator("a")
					.evaluateAll((links) =>
						links.map((link) => link.getAttribute("href")),
					),
			).toEqual(navigationOn(kind, language));

			for (const site of bookingOn(path)) {
				expect(html).toContain(`href="${site}"`);
			}
			for (const other of otherStudioOn(path)) {
				expect(html).not.toContain(other);
			}
		});

		if (canonical === null) {
			test("asks search engines to leave it out", async ({ page }) => {
				await page.goto(path);
				await expect(page.locator(canonicalLinks)).toHaveCount(0);
				expect(await crawlersSkipping(page)).toContain("robots");
			});
		} else {
			test("names its one canonical address", async ({ page }) => {
				await page.goto(path);
				// The only one on the page, and in the head, where search
				// engines read it.
				await expect(page.locator(canonicalLinks)).toHaveCount(1);
				const link = page.locator(`head > ${canonicalLinks}`);
				await expect(link).toHaveCount(1);
				await expect(link).toHaveAttribute("href", canonical);
				// Google doesn't use a canonical link that marks another
				// version of the page.
				await Promise.all(
					["hreflang", "lang", "media", "type"].map(
						async (attribute) => {
							await expect(link).not.toHaveAttribute(attribute);
						},
					),
				);
				// Nothing tells search engines to skip it, as the build checks.
				// Other robots rules, like max-image-preview, are fine.
				expect(await crawlersSkipping(page)).toEqual([]);
			});
		}
	});
}

// Netlify's forced rules give the not-found pages' own addresses a real
// 404 too; the preview (scripts/netlifyPreview.mts) does the same.
for (const [path, language] of [
	["/404", "en"],
	["/es/404", "es"],
] as const) {
	test(`${path} answers 404 in its language`, async ({ page }) => {
		const response = await page.goto(path);
		expect(response?.status()).toBe(404);
		await expect(page.locator("html")).toHaveAttribute("lang", language);
	});
}

// /es in another letter case first goes to /es, so the language never
// depends on case.
test("/ES/nope redirects to /es/nope, the Spanish not-found page", async ({
	page,
}) => {
	const response = await page.goto("/ES/nope");
	expect(
		(await response?.request().redirectedFrom()?.response())?.status(),
	).toBe(301);
	expect(new URL(page.url()).pathname).toBe("/es/nope");
	expect(response?.status()).toBe(404);
	await expect(page.locator("html")).toHaveAttribute("lang", "es");
});

for (const file of ["/robots.txt", "/sitemap.xml", "/llms.txt"]) {
	test(`${file} is there, with the site's own address`, async ({
		request,
	}) => {
		const response = await request.get(file);
		expect(response.status()).toBe(200);
		expect(await response.text()).toContain(`${siteOrigin}/`);
	});
}

// The Book card is the browser's own <details>, so it works with no
// script at all.
test("the hero's Book card opens without JavaScript", async ({ page }) => {
	await page.goto("/");
	const summary = page.getByRole("main").locator("summary");
	await summary.focus();
	await page.keyboard.press("Enter");
	const card = summary.locator("xpath=..");
	await expect(card).toHaveAttribute("open", "");
	await page.keyboard.press("Tab");
	await expect(card.getByRole("link").nth(0)).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(card.getByRole("link").nth(1)).toBeFocused();
	expect(
		await card
			.getByRole("link")
			.evaluateAll((links) =>
				links.map((link) => link.getAttribute("href")),
			),
	).toEqual([squareSites.bareSkin, squareSites.cherryGlow]);
});
