import type { Download, Page, Request } from "@playwright/test";
import { expect, test } from "@playwright/test";

import {
	openPage,
	serveFontsFromCacheInEachTest,
	sitePages,
	waitForApp,
} from "./pages.mts";

// Several tests open pages without openPage, or in new tabs, and each
// page's app waits for the fonts' stylesheet.
serveFontsFromCacheInEachTest();

/** Where a page's language link leads: the same studio, or the other language's home. */
function alternateOf(path: string, language: string) {
	if (path.endsWith("/bare-skin") || path.endsWith("/cherry-glow")) {
		const slug = path.slice(path.lastIndexOf("/"));
		return language === "es" ? slug : `/es${slug}`;
	}
	return language === "es" ? "/" : "/es";
}

function pathOf(page: { url: () => string }) {
	return new URL(page.url()).pathname;
}

for (const { name, path, language } of sitePages) {
	test(`${name} switches to the other language, and Back returns`, async ({
		page,
	}) => {
		const target = alternateOf(path, language);
		await openPage(page, path);
		await page
			.getByRole("contentinfo")
			.locator("a[hreflang]")
			.press("Enter");
		await page.waitForURL((url) => url.pathname === target);
		await waitForApp(page);
		await expect(page.locator("html")).not.toHaveAttribute(
			"lang",
			language,
		);

		// Back to where the visitor was, even with the new choice saved.
		await page.goBack();
		await page.waitForURL((url) => url.pathname === path);
		await expect(page.locator("html")).toHaveAttribute("lang", language);
		await page.goForward();
		await page.waitForURL((url) => url.pathname === target);
	});
}

test("a choice made with a language link applies to / in a new tab", async ({
	page,
	context,
}) => {
	await openPage(page, "/");
	await page.getByRole("contentinfo").locator("a[hreflang]").press("Enter");
	await page.waitForURL((url) => url.pathname === "/es");

	const tab = await context.newPage();
	await tab.goto("/", { waitUntil: "commit" });
	await tab.waitForURL((url) => url.pathname === "/es");
	await waitForApp(tab);
});

/**
 * Answers an odd spelling of an address with a page the build wrote, as
 * Netlify can, whatever the server under test answers there, and keeps
 * the app's scripts from loading: these tests are about before it starts.
 */
async function sendBeforeTheApp(
	page: Page,
	spelling: string,
	sent: string,
	change: (html: string) => string = (html) => html,
) {
	const html = await (await page.request.get(sent)).text();
	await page.route(
		(url) => url.pathname === spelling,
		async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "text/html; charset=utf-8",
				body: change(html),
			});
		},
	);
	await page.route(/\/assets\/[^/]+\.js$/u, async (route) => {
		await route.abort();
	});
}

// Before the app starts, the page keeps the address it was sent at, like
// /es.html/, which Netlify can answer with the Spanish home page. Following
// English from there is still a choice.
test("following English from /es.html/ before the app starts saves English", async ({
	page,
}) => {
	await sendBeforeTheApp(page, "/es.html/", "/es");
	await page.goto("/es.html/");
	expect(pathOf(page)).toBe("/es.html/");
	await expect(page.locator("html")).toHaveAttribute("lang", "es");
	await page.getByRole("contentinfo").locator("a[hreflang]").press("Enter");
	await page.waitForURL((url) => url.pathname === "/", {
		waitUntil: "domcontentloaded",
	});
	expect(
		await page.evaluate(() =>
			localStorage.getItem("beauty-space-language"),
		),
	).toBe("en");
});

// Netlify can answer /es%2Fbare-skin with the Spanish /es/bare-skin, an
// address the language script would read as English, and the next page
// judges this one's language by its address. So the page takes its own
// address at once, before the app starts.
test.describe("at /es%2Fbare-skin, before the app starts", () => {
	test("the page takes its own address, and following English saves English", async ({
		page,
	}) => {
		await sendBeforeTheApp(page, "/es%2Fbare-skin", "/es/bare-skin");
		await page.goto("/es%2Fbare-skin?ref=x");
		await expect(page.locator("html")).toHaveAttribute("lang", "es");
		const { pathname, search } = new URL(page.url());
		expect(`${pathname}${search}`).toBe("/es/bare-skin?ref=x");
		await page
			.getByRole("contentinfo")
			.locator("a[hreflang]")
			.press("Enter");
		await page.waitForURL((url) => url.pathname === "/bare-skin", {
			waitUntil: "domcontentloaded",
		});
		expect(
			await page.evaluate(() =>
				localStorage.getItem("beauty-space-language"),
			),
		).toBe("en");
	});

	test("following its Spanish home link keeps English saved", async ({
		page,
	}) => {
		await sendBeforeTheApp(page, "/es%2Fbare-skin", "/es/bare-skin");
		await page.goto("/bare-skin");
		await page.evaluate(() => {
			localStorage.setItem("beauty-space-language", "en");
		});
		await page.goto("/es%2Fbare-skin");
		await expect(page.locator("html")).toHaveAttribute("lang", "es");
		// The wordmark, at every width.
		await page
			.getByRole("banner")
			.getByRole("link", { name: "Beauty Space Co", exact: true })
			.press("Enter");
		await page.waitForURL((url) => url.pathname === "/es", {
			waitUntil: "domcontentloaded",
		});
		expect(
			await page.evaluate(() =>
				localStorage.getItem("beauty-space-language"),
			),
		).toBe("en");
	});

	// A link's rel is a list of words in any case, as the build reads it.
	test("the page takes its own address with its canonical's rel written another way", async ({
		page,
	}) => {
		await sendBeforeTheApp(
			page,
			"/es%2Fbare-skin",
			"/es/bare-skin",
			(html) => html.replace('rel="canonical"', 'rel="Canonical "'),
		);
		await page.goto("/es%2Fbare-skin");
		await expect(page.locator('link[rel="Canonical "]')).toHaveCount(1);
		expect(pathOf(page)).toBe("/es/bare-skin");
	});
});

test("reloading / keeps it in English, even with Spanish saved", async ({
	page,
}) => {
	await openPage(page, "/");
	await page.evaluate(() => {
		localStorage.setItem("beauty-space-language", "es");
	});
	await page.reload();
	await waitForApp(page);
	expect(pathOf(page)).toBe("/");
});

test.describe("with a Spanish browser", () => {
	test.use({ locale: "es-MX" });

	// An empty query keeps its "?" in the address the script leaves from.
	for (const address of ["/", "/?"]) {
		test(`the first visit to ${address} opens /es, without taking it for a choice`, async ({
			page,
		}) => {
			await page.goto(address, { waitUntil: "commit" });
			await page.waitForURL((url) => url.pathname === "/es");
			await waitForApp(page);
			await expect(page.locator("html")).toHaveAttribute("lang", "es");
			expect(
				await page.evaluate(() => [
					localStorage.getItem("beauty-space-language"),
					sessionStorage.getItem("beauty-space-language-switched"),
				]),
			).toEqual([null, null]);
		});
	}

	test("after choosing English, / stays English in a new tab", async ({
		page,
		context,
	}) => {
		await page.goto("/", { waitUntil: "commit" });
		await page.waitForURL((url) => url.pathname === "/es");
		await waitForApp(page);
		await page
			.getByRole("contentinfo")
			.locator("a[hreflang]")
			.press("Enter");
		await page.waitForURL((url) => url.pathname === "/");

		const tab = await context.newPage();
		await tab.goto("/");
		await waitForApp(tab);
		expect(pathOf(tab)).toBe("/");
	});

	test("an English studio page keeps its language", async ({ page }) => {
		await openPage(page, "/bare-skin");
		expect(pathOf(page)).toBe("/bare-skin");
	});
});

/** Whether an address is the Spanish home page. */
function isSpanishHome(url: URL) {
	return url.pathname === "/es";
}

/**
 * Watches the browser for /es, from before a key is pressed on a link in
 * this page: a Spanish page opening, from a request for /es or, in
 * Safari, whose new tabs' first request doesn't count as one, a new tab or
 * window; or /es downloading.
 */
function watchForSpanish(page: Page) {
	const context = page.context();
	let isStarted = false;
	let isDownloaded = false;
	const onRequest = (request: Request) => {
		if (
			request.isNavigationRequest() &&
			isSpanishHome(new URL(request.url()))
		) {
			isStarted = true;
		}
	};
	const onPage = () => {
		isStarted = true;
	};
	const onDownload = (download: Download) => {
		if (isSpanishHome(new URL(download.url()))) {
			isDownloaded = true;
		}
	};
	context.on("request", onRequest);
	context.on("page", onPage);
	page.on("download", onDownload);
	return {
		/**
		 * What the browser did with /es. Called once the key is delivered,
		 * it gives the browser a few seconds from then to start a page or
		 * a download, and as long as the test allows for a page to arrive
		 * and its first script, which saves the choice, to run.
		 */
		async outcome() {
			const hasStarted = await new Promise<boolean>((resolve) => {
				const check = setInterval(() => {
					if (isStarted || isDownloaded) {
						clearInterval(check);
						resolve(true);
					}
				}, 100);
				setTimeout(() => {
					clearInterval(check);
					resolve(isStarted || isDownloaded);
				}, 8000);
			});
			context.off("request", onRequest);
			context.off("page", onPage);
			// The page may be a new tab, which only exists after its request.
			const spanishPage = () =>
				context
					.pages()
					.find((open) => isSpanishHome(new URL(open.url())));
			// A request for /es can still turn into a download, so what it
			// became decides: a page at /es, or a download of it.
			if (hasStarted) {
				await expect
					.poll(() => spanishPage() !== undefined || isDownloaded, {
						timeout: 40_000,
					})
					.toBe(true);
			}
			page.off("download", onDownload);
			const opened = spanishPage();
			await opened?.waitForLoadState("domcontentloaded");
			return { opened: opened !== undefined, downloaded: isDownloaded };
		},
	};
}

// What a key held with Enter does to a link differs by browser: open it in
// a tab, a window or a split view, download it, or nothing. The language
// link does what a plain link does, download included, and Spanish is
// remembered exactly when a Spanish page opens.
test.describe("with keys held", () => {
	test.skip(
		({ isMobile }) => isMobile,
		"The computer projects cover both engines.",
	);

	for (const keys of [
		"Enter",
		"Alt+Enter",
		"Control+Alt+Enter",
		"Meta+Enter",
		"Shift+Enter",
	]) {
		test(`${keys} on Español does what it does on any link, and remembers Spanish exactly when it opens`, async ({
			page,
			context,
		}) => {
			// Room for two slow tabs to arrive after their start windows.
			test.setTimeout(150_000);
			// First what the browser itself does with these keys on a plain
			// link to /es, outside the app.
			await openPage(page, "/");
			await page.evaluate(() => {
				const control = document.createElement("a");
				control.id = "control-link";
				control.href = "/es";
				control.textContent = "Control";
				document.body.append(control);
			});
			const control = watchForSpanish(page);
			await page.locator("#control-link").press(keys);
			const controlDid = await control.outcome();

			// Then the same from a fresh start, on the footer's language
			// link: nothing saved, and no other tab open.
			await Promise.all(
				context
					.pages()
					.filter((other) => other !== page)
					.map(async (other) => other.close()),
			);
			await page.evaluate(() => {
				localStorage.clear();
			});
			await page.goto("/");
			await waitForApp(page);
			const spanish = watchForSpanish(page);
			await page
				.getByRole("contentinfo")
				.locator("a[hreflang]")
				.press(keys);
			const did = await spanish.outcome();
			expect(
				did,
				"the language link does what a plain link does",
			).toEqual(controlDid);
			const saved = await page.evaluate(() =>
				localStorage.getItem("beauty-space-language"),
			);
			expect(saved).toBe(did.opened ? "es" : null);
		});
	}
});
