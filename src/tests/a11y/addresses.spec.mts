import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import {
	canonicalLinks,
	serveFontsFromCacheInEachTest,
	sitePages,
	waitForApp,
} from "./pages.mts";

// These open pages without openPage, and each page's app waits for the
// fonts' stylesheet.
serveFontsFromCacheInEachTest();

// The address decides the page, not the screen: one Chromium and one
// WebKit project are enough.
test.skip(
	({ isMobile }) => isMobile,
	"The computer projects cover both engines.",
);

const notFoundPages = new Set(["/404", "/es/404"]);

/** Each of the site's pages by the path it's written for: the not-found pages by /404 and /es/404. */
const pagesByPath = new Map(
	sitePages.map((sitePage) => [
		sitePage.kind === "not-found"
			? `${sitePage.language === "es" ? "/es" : ""}/404`
			: sitePage.path,
		sitePage,
	]),
);

/** Checks that the page on screen is this one, by its language, title and canonical address. */
async function expectShowing(page: Page, path: string) {
	const shown = pagesByPath.get(path);
	expect(shown, `${path} is one of the site's pages`).toBeDefined();
	if (shown === undefined) {
		return;
	}
	await expect(page.locator("html")).toHaveAttribute("lang", shown.language);
	await expect(page).toHaveTitle(shown.title);
	const canonical = page.locator(canonicalLinks);
	if (shown.canonical === null) {
		await expect(canonical).toHaveCount(0);
	} else {
		await expect(canonical).toHaveAttribute("href", shown.canonical);
	}
}

/**
 * Other spellings of the site's addresses, and the page each one has to
 * end on. Netlify folds repeated slashes, decodes escapes like %2D,
 * ignores a trailing slash and finds files in any letter case, while its
 * rules match case exactly. scripts/netlifyPreview.mts makes the preview
 * do the same. Some of these answer with a 301 on Netlify (/index, /ES/…,
 * /404.html), which the browser follows, so only where each ends counts.
 */
const addresses = [
	["/es/", "/es"],
	["/bare-skin/", "/bare-skin"],
	["/es/cherry-glow//", "/es/cherry-glow"],
	["/ES", "/es"],
	["/Es/bare-skin", "/es/bare-skin"],
	["/ES/nope", "/es/404"],
	["/eS/nope", "/es/404"],
	["//", "/"],
	["/%2F", "/"],
	["/es//bare-skin", "/es/bare-skin"],
	["//es/bare-skin", "/es/bare-skin"],
	["//es/nope", "/es/404"],
	["/bare%2Dskin", "/bare-skin"],
	["/e%73", "/es"],
	["/%65s/nope", "/es/404"],
	["/%65s/bare-skin", "/es/bare-skin"],
	["/e%73/%E9", "/es/404"],
	["/index.html", "/"],
	["/index", "/"],
	["/INDEX.html", "/"],
	["/%69ndex.html", "/"],
	["/index%2Ehtml", "/"],
	["/es.html", "/es"],
	["/bare-skin.html", "/bare-skin"],
	["/es/bare-skin.html", "/es/bare-skin"],
	["/nope", "/404"],
	["/es/nope", "/es/404"],
	["/cherry-glow/extra", "/404"],
	["/404", "/404"],
	["/es/404", "/es/404"],
	["/404.html", "/404"],
	["/es/404.html", "/es/404"],
	// An escaped line break, which the router's catch-all can't match.
	["/es/unknown%0Ademo", "/es/404"],
	["/foo%0D", "/404"],
	["/es/a%E2%80%A8b", "/es/404"],
] as const;

/**
 * Addresses whose page depends on how far Netlify's case-blind file lookup
 * goes, which only a Deploy Preview shows. Each has the page the router
 * draws there and the pages the server may send. If the server sends the
 * router's page, or a page the router draws at its own address, React
 * takes it over. If it sends a not-found page where the router draws a
 * real one, React draws the router's page from scratch instead (see
 * main.tsx), under the not-found page's 404 status.
 */
const eitherWay = [
	["/Bare-Skin", "/bare-skin", ["/bare-skin", "/404"]],
	["/es/BARE-SKIN", "/es/bare-skin", ["/es/bare-skin", "/es/404"]],
	["/BARE-SKIN.HTML", "/404", ["/bare-skin", "/404"]],
	["/es%2Fbare-skin", "/404", ["/es/bare-skin", "/404"]],
	// The Kelvin sign, which some case-blind lookups read as a k.
	["/bare-s%E2%84%AAin", "/404", ["/bare-skin", "/404"]],
] as const;

/** How React starts: drawing from scratch only for a not-found page where the router draws a real one. */
function expectedStart(served: string | null, drawn: string) {
	return served !== null &&
		notFoundPages.has(served) &&
		!notFoundPages.has(drawn)
		? "skipped"
		: null;
}

/**
 * Loads an address the way a visitor's browser asks for it. Returns the
 * status the page arrived with, the page the server sent, and the errors
 * the page throws.
 */
async function arrive(page: Page, address: string, baseURL?: string) {
	const errors: string[] = [];
	page.on("pageerror", (error) => {
		errors.push(error.message);
	});
	// Joined by hand: page.goto("//es/…") would read es as a host.
	const response = await page.goto(
		`${new URL(baseURL ?? "http://localhost").origin}${address}`,
	);
	await page.locator("html[data-ready]").waitFor({ state: "attached" });
	return {
		status: response?.status(),
		served: await page.locator("#root").getAttribute("data-page"),
		errors,
	};
}

/**
 * Addresses that redirect, and where to: the first answer, before a
 * browser follows it, as netlify.toml's forced rules and Netlify's own
 * handling of the home page's file give it. The addresses table above
 * lists the page each one ends on, and the tests below check that.
 */
const redirects = [
	["/404.html", "/404"],
	["/es/404.html", "/es/404"],
	["/ES", "/es/"],
	["/ES/nope", "/es/nope"],
	["/eS/nope", "/es/nope"],
	["/Es/bare-skin", "/es/bare-skin"],
	["/%2F", "/"],
	["/index", "/"],
	["/%69ndex.html", "/"],
] as const;

for (const [address, location] of redirects) {
	test(`${address} first answers with a 301 to ${location}`, async ({
		request,
		baseURL,
	}) => {
		const origin = new URL(baseURL ?? "http://localhost").origin;
		const response = await request.get(`${origin}${address}?ref=x`, {
			maxRedirects: 0,
		});
		expect(response.status()).toBe(301);
		// Read the way a browser reads it: against the address it answers,
		// so a relative Location like es/404 can't pass for /es/404, and
		// one on another site can't pass either.
		const to = new URL(
			response.headers()["location"] ?? "",
			response.url(),
		);
		expect(to.href).toBe(`${origin}${location}?ref=x`);
	});
}

for (const [address, expected] of addresses) {
	test(`${address} ends on ${expected}, taken over cleanly`, async ({
		page,
		baseURL,
	}) => {
		const { status, served, errors } = await arrive(page, address, baseURL);
		expect(served, "the page the server sent").toBe(expected);
		expect(status).toBe(notFoundPages.has(expected) ? 404 : 200);
		// React took over that same page rather than drawing another.
		await waitForApp(page);
		await expectShowing(page, expected);
		expect(errors).toEqual([]);
	});
}

for (const [address, drawn, allowed] of eitherWay) {
	test(`${address} is drawn to match whichever page arrives`, async ({
		page,
		baseURL,
	}) => {
		const { status, served, errors } = await arrive(page, address, baseURL);
		expect(allowed, "the page the server sent").toContain(served);
		expect(status).toBe(notFoundPages.has(served ?? "") ? 404 : 200);
		const start = expectedStart(served, drawn);
		expect(await page.locator("html").getAttribute("data-hydration")).toBe(
			start,
		);
		await expectShowing(page, start === "skipped" ? drawn : (served ?? ""));
		expect(errors).toEqual([]);
	});
}

// Netlify might send a not-found page for a studio's address in other
// letter case, where the router draws the studio. The preview never does,
// so these send the real not-found page at that address themselves.
for (const [address, notFoundAt, sent, studio] of [
	["/Bare-Skin", "/nope", "/404", "/bare-skin"],
	["/es/Cherry-Glow", "/es/nope", "/es/404", "/es/cherry-glow"],
] as const) {
	test(`a not-found page sent for ${address} gives way to ${studio}`, async ({
		page,
		baseURL,
	}) => {
		const origin = new URL(baseURL ?? "http://localhost").origin;
		const notFound = await (
			await page.request.get(`${origin}${notFoundAt}`)
		).text();
		await page.route(
			(url) => url.pathname === address,
			async (route) => {
				await route.fulfill({
					status: 404,
					contentType: "text/html; charset=utf-8",
					body: notFound,
				});
			},
		);
		const { status, served, errors } = await arrive(
			page,
			`${address}?ref=test#about`,
			baseURL,
		);
		expect([status, served]).toEqual([404, sent]);
		// React drew the studio from scratch, with its own head tags.
		expect(await page.locator("html").getAttribute("data-hydration")).toBe(
			"skipped",
		);
		await expectShowing(page, studio);
		await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
		const { pathname, search, hash } = new URL(page.url());
		expect([pathname, search, hash]).toEqual([
			address,
			"?ref=test",
			"#about",
		]);
		expect(errors).toEqual([]);
	});
}
