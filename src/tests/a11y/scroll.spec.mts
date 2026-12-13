import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { socialLinks } from "../../config/site.ts";
import {
	enterState,
	nextKey,
	openPage,
	pageStates,
	serveFontsFromCacheInEachTest,
	waitForApp,
} from "./pages.mts";

// A link the router follows draws a page with other fonts, and the tests
// end without waiting for them.
serveFontsFromCacheInEachTest();

/** How far down the page is scrolled. */
function scrolled(page: Page) {
	return page.evaluate(() => window.scrollY);
}

/** Scrolls to the very bottom and returns how far down that is. */
async function scrollToBottom(page: Page) {
	await page.evaluate(() => {
		window.scrollTo(0, document.documentElement.scrollHeight);
	});
	const bottom = await scrolled(page);
	expect(bottom, "the page is too short to scroll").toBeGreaterThan(0);
	return bottom;
}

/** Waits until the page is scrolled to `place`, within a pixel. */
async function expectScrolledTo(page: Page, place: number) {
	await expect
		.poll(async () => Math.abs((await scrolled(page)) - place))
		.toBeLessThan(1);
}

/** Where a page load scrolls a section to: its top, less its scroll margin, as far as the page goes. */
function sectionPlace(page: Page, id: string) {
	return page.evaluate((sectionId) => {
		const section = document.getElementById(sectionId);
		if (section === null) {
			throw new Error(`The page has no #${sectionId}.`);
		}
		const margin = getComputedStyle(section).scrollMarginTop;
		const top =
			section.getBoundingClientRect().top +
			window.scrollY -
			Number(margin.replace("px", ""));
		return Math.min(
			top,
			document.documentElement.scrollHeight - window.innerHeight,
		);
	}, id);
}

/** The header's link to a section: in the bar from 768px wide, else in the mobile menu, opened first. */
async function followSectionLink(page: Page, id: string) {
	const menuButton = pageStates.mobileMenu.trigger(page);
	if (await menuButton.isVisible()) {
		await menuButton.press("Enter");
		await expect(menuButton).toHaveAttribute("aria-expanded", "true");
	}
	await page
		.getByRole("banner")
		.locator(`a[href="#${id}"]`)
		.filter({ visible: true })
		.press("Enter");
}

/**
 * Presses the key that moves to the next link, and checks that it lands in
 * the new page's content, not back where the link was, like the footer,
 * which would scroll the page down to it again.
 */
async function expectNextInContent(page: Page, browserName: string) {
	await page.keyboard.press(nextKey(browserName));
	await expect(page.getByRole("main").locator(":focus")).toHaveCount(1);
}

/**
 * Swipes up on a part of the page with a finger, as a touch screen does,
 * which scrolls only what lets a swipe through. Only Chromium can do this,
 * through its DevTools protocol.
 */
async function swipeUp(page: Page, part: Locator) {
	const box = await part.boundingBox();
	if (box === null) {
		throw new Error("There's nothing on the screen to swipe.");
	}
	const session = await page.context().newCDPSession(page);
	await session.send("Input.synthesizeScrollGesture", {
		x: box.x + box.width / 2,
		y: box.y + box.height * 0.8,
		yDistance: -box.height * 0.6,
		gestureSourceType: "touch",
		repeatCount: 3,
	});
	await session.detach();
}

function wordmark(page: Page, part: "banner" | "contentinfo") {
	return page
		.getByRole(part)
		.getByRole("link", { name: "Beauty Space Co", exact: true });
}

// Links the router follows swap the page without loading one. Each opens
// its page at the top, the way a page that loads does, with the keyboard
// going on from there. Playwright's WebKit misplaces clicks on macOS 26,
// so links are pressed with Enter.

test("a waxer's card opens her page at the top, and Back returns to the card", async ({
	page,
	browserName,
}) => {
	await openPage(page, "/");
	const card = page.getByRole("main").locator('a[href="/bare-skin"]');
	await card.scrollIntoViewIfNeeded();
	const atCard = await scrolled(page);
	expect(atCard).toBeGreaterThan(0);

	await card.press("Enter");
	await page.waitForURL((url) => url.pathname === "/bare-skin");
	await expectScrolledTo(page, 0);
	await expectNextInContent(page, browserName);

	await page.goBack();
	await page.waitForURL((url) => url.pathname === "/");
	await expectScrolledTo(page, atCard);
	await expect(card).toBeInViewport();
});

test("the wordmark opens the home page at the top, from a waxer's page and from the home page itself", async ({
	page,
	browserName,
}) => {
	await openPage(page, "/es/cherry-glow");
	await scrollToBottom(page);
	await wordmark(page, "contentinfo").press("Enter");
	await page.waitForURL((url) => url.pathname === "/es");
	await expectScrolledTo(page, 0);
	await expectNextInContent(page, browserName);

	await scrollToBottom(page);
	await wordmark(page, "banner").press("Enter");
	await expectScrolledTo(page, 0);
	await expectNextInContent(page, browserName);
});

// The new page's content holds the keyboard until it moves on. A press
// inside it moves it on too: Chromium would otherwise keep the focus on
// the content, and Tab would go back up to the first link of the page,
// not on from the press. WebKit goes on from the press either way.
test("after a router link, Tab goes on from a press in the new page", async ({
	page,
	browserName,
}) => {
	test.skip(
		browserName !== "chromium",
		"Playwright's WebKit misplaces mouse clicks on macOS 26.",
	);
	await openPage(page, "/bare-skin");
	await scrollToBottom(page);
	await wordmark(page, "contentinfo").press("Enter");
	await page.waitForURL((url) => url.pathname === "/");
	await expectScrolledTo(page, 0);

	const heading = page.locator("#meet-heading");
	await heading.scrollIntoViewIfNeeded();
	const atHeading = await scrolled(page);
	await heading.click();
	await page.keyboard.press("Tab");
	await expect(
		page.getByRole("main").locator('a[href="/bare-skin"]'),
	).toBeFocused();
	expect(await scrolled(page)).toBeGreaterThanOrEqual(atHeading);
});

test("the wordmark closes the open mobile menu and opens the home page at the top", async ({
	page,
	browserName,
}) => {
	await openPage(page, "/bare-skin");
	await scrollToBottom(page);
	await enterState(page, pageStates.mobileMenu);

	await wordmark(page, "banner").press("Enter");
	await page.waitForURL((url) => url.pathname === "/");
	await expectScrolledTo(page, 0);
	await expect(pageStates.mobileMenu.trigger(page)).toHaveAttribute(
		"aria-expanded",
		"false",
	);
	await expectNextInContent(page, browserName);
});

// The billing spec scrolls a menu as a script does, which works whatever a
// finger can do there. On a short phone the mobile menu runs past the
// screen, so a swipe has to scroll it, down to both studios' profiles at
// its foot.
test("on a short phone, a swipe scrolls the mobile menu down to both studios' profiles", async ({
	page,
	browserName,
	hasTouch,
}) => {
	test.skip(
		browserName !== "chromium" || !hasTouch,
		"Only Chromium on a touch screen can swipe like a finger here.",
	);
	await page.setViewportSize({ width: 360, height: 480 });
	await openPage(page, "/");
	await enterState(page, pageStates.mobileMenu);
	const menu = page.locator("#mobile-menu");
	const hrefs: string[] = Object.values(socialLinks).flatMap((profiles) =>
		Object.values(profiles),
	);
	expect(
		await menu.evaluate(
			(element, wanted) =>
				wanted.filter((href) =>
					[...element.querySelectorAll("a[href]")].some(
						(link) =>
							link.getAttribute("href") === href &&
							link.getBoundingClientRect().bottom > innerHeight,
					),
				),
			hrefs,
		),
		"the profiles that run past the screen, which only a swipe can bring up",
	).not.toEqual([]);
	const before = await menu.evaluate((element) => element.scrollTop);

	await swipeUp(page, menu);
	await Promise.all(
		hrefs.map(async (href) =>
			expect(menu.locator(`a[href="${href}"]`)).toBeInViewport({
				ratio: 1,
			}),
		),
	);
	expect(
		await menu.evaluate((element) => element.scrollTop),
		"how far the swipe scrolled the menu",
	).toBeGreaterThan(before);
});

// The rest is the browser's own. With React Router's <ScrollRestoration>,
// this fails in Chromium and WebKit: Back to the top stays at the services
// section, and the language link opens the Spanish page as far down as
// the home page was.
test("section links, Back, and the language link scroll as the browser does", async ({
	page,
}) => {
	await openPage(page, "/");
	await followSectionLink(page, "services");
	const atServices = await sectionPlace(page, "services");
	await expectScrolledTo(page, atServices);
	await followSectionLink(page, "about");
	await expectScrolledTo(page, await sectionPlace(page, "about"));

	await page.goBack();
	await expectScrolledTo(page, atServices);
	await page.goBack();
	await expectScrolledTo(page, 0);

	await scrollToBottom(page);
	await page.getByRole("contentinfo").locator("a[hreflang]").press("Enter");
	await page.waitForURL((url) => url.pathname === "/es");
	await waitForApp(page);
	await expectScrolledTo(page, 0);
});

/**
 * Starts counting the scrolls the page's own scripts ask for, in this
 * document: scroll, scrollBy and scrollTo, on the window or any element,
 * and scrollIntoView. The browser's own scrolling, as on Back, doesn't
 * count. Returns a way to read the count.
 */
async function countScriptScrolls(page: Page) {
	await page.evaluate(() => {
		const calls: string[] = [];
		Reflect.set(window, "scriptScrolls", calls);
		const watch = (target: object, name: string) => {
			const original: unknown = Reflect.get(target, name);
			if (typeof original === "function") {
				Reflect.set(
					target,
					name,
					function watched(this: unknown, ...args: unknown[]) {
						calls.push(name);
						const result: unknown = Reflect.apply(
							original,
							this,
							args,
						);
						return result;
					},
				);
			}
		};
		for (const name of ["scroll", "scrollBy", "scrollTo"]) {
			watch(window, name);
			watch(Element.prototype, name);
		}
		watch(Element.prototype, "scrollIntoView");
	});
	return async () =>
		page.evaluate(async () => {
			// After the frame that draws the page Back or Forward went to.
			await new Promise((resolve) => {
				requestAnimationFrame(() => {
					requestAnimationFrame(resolve);
				});
			});
			return String(Reflect.get(window, "scriptScrolls"));
		});
}

// Back and Forward are the browser's: nothing scrolls to the address's
// section again, escaped letters or not, which would lose how far past it
// the visitor was. Where that is differs by browser: WebKit returns there,
// and Chromium itself goes back to the section's top, even on a page with
// no scripts.
for (const hash of ["#services", "#%73ervices"]) {
	test(`Back and Forward to ${hash} leave the scroll to the browser`, async ({
		page,
	}) => {
		await openPage(page, `/${hash}`);
		await expectScrolledTo(page, await sectionPlace(page, "services"));
		await page.evaluate(() => {
			window.scrollBy(0, 150);
		});
		await followSectionLink(page, "about");
		await expectScrolledTo(page, await sectionPlace(page, "about"));

		const scriptScrolls = await countScriptScrolls(page);
		await page.goBack();
		await page.waitForURL((url) => url.hash === hash);
		expect(await scriptScrolls()).toBe("");
		await page.goForward();
		await page.waitForURL((url) => url.hash === "#about");
		expect(await scriptScrolls()).toBe("");
	});
}

// When the server sends a not-found page where the router draws the home
// page, React draws it from scratch (see main.tsx). It draws it at once,
// while the browser still looks for the section the address names, which
// the page it was sent didn't have, so the browser finds it, escaped
// letters and all. Drawn a task later, Chromium stays at the top.
test("a home page drawn from scratch opens at the section its address names", async ({
	page,
	baseURL,
}) => {
	const origin = new URL(baseURL ?? "http://localhost").origin;
	const notFound = await (await page.request.get(`${origin}/404`)).text();
	await page.route(
		(url) => url.pathname === "/",
		async (route) => {
			await route.fulfill({
				status: 404,
				contentType: "text/html; charset=utf-8",
				body: notFound,
			});
		},
	);
	// Not openPage, which checks that React took over the page as sent.
	const response = await page.goto("/#%73ervices");
	expect(response?.status()).toBe(404);
	await page.locator("html[data-ready]").waitFor({ state: "attached" });
	expect(await page.locator("html").getAttribute("data-hydration")).toBe(
		"skipped",
	);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	await expectScrolledTo(page, await sectionPlace(page, "services"));
});
