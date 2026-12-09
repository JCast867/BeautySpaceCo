import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { bookingLinks } from "../../config/site.ts";
import {
	googleFonts,
	nextKey,
	openPage,
	serveFontsFromCacheInEachTest,
	waitForApp,
} from "./pages.mts";

// The first test opens its page without openPage, and the app waits for
// the fonts' stylesheet.
serveFontsFromCacheInEachTest();

// A tap can land on a card's link, so that the tests never leave the site,
// requests to other sites fail, apart from the fonts.
test.beforeEach(async ({ page, baseURL }) => {
	const site = new URL(baseURL ?? "http://localhost").origin;
	await page.route(
		(url) => url.origin !== site && !googleFonts.test(url.href),
		async (route) => {
			await route.abort();
		},
	);
});

// The Book card is the browser's own <details>, so a visitor can open it
// before the app's script has loaded. Once the app starts, the card has to
// stay open and keep working.
test("Book cards opened before the app starts keep working once it does", async ({
	page,
	browserName,
}) => {
	let release: (() => void) | undefined;
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	let isHeld = false;
	// Holds the app's scripts back until the card is open.
	await page.route(/\/assets\/[^/]+\.js$/u, async (route) => {
		isHeld = true;
		await released;
		await route.continue();
	});
	// Not openPage, which waits for the app, nor a plain goto, whose wait
	// for the load event would never end while the script is held.
	await page.goto("/", { waitUntil: "commit" });
	const summary = page.getByRole("main").locator("summary");
	await summary.waitFor();
	await expect
		.poll(() => isHeld, {
			message: "The app's script was never held back.",
		})
		.toBe(true);
	// The header's card and then the hero's, both opened by the browser on
	// its own before the app starts, with focus moved into the hero's.
	const header = page.getByRole("banner").locator("summary");
	const headerCard = header.locator("xpath=..");
	const card = summary.locator("xpath=..");
	const links = card.getByRole("link");
	await header.focus();
	await page.keyboard.press("Enter");
	await summary.focus();
	await page.keyboard.press("Enter");
	await expect(headerCard).toHaveAttribute("open", "");
	await expect(card).toHaveAttribute("open", "");
	await page.keyboard.press(nextKey(browserName));
	await expect(links.nth(0)).toBeFocused();
	await expect(page.locator("html")).not.toHaveAttribute("data-ready");

	release?.();
	await waitForApp(page);
	await expect(links).toHaveCount(2);
	// Still as the visitor left them once the app has started: both open,
	// focus in the hero's.
	await expect(card).toHaveAttribute("open", "");
	await expect(headerCard).toHaveAttribute("open", "");
	await expect(links.nth(0)).toBeFocused();

	// The app's Escape closes both, and puts focus back on the button of
	// the card it was in.
	await page.keyboard.press("Escape");
	await expect(card).not.toHaveAttribute("open");
	await expect(headerCard).not.toHaveAttribute("open");
	await expect(summary).toBeFocused();
});

// Opening a studio's site in a new tab or window keeps the card open here,
// with focus on its link, so the visitor carries on where they were.
test("a Book link opened in a new tab leaves its card open and focused", async ({
	page,
	context,
	browserName,
	isMobile,
}) => {
	test.skip(isMobile, "The computer projects cover both engines.");
	await openPage(page, "/");
	const summary = page.getByRole("main").locator("summary");
	const card = summary.locator("xpath=..");
	await summary.press("Enter");
	await page.keyboard.press(nextKey(browserName));
	const link = card.getByRole("link").nth(0);
	await expect(link).toBeFocused();
	await expect(link).toHaveAttribute("href", bookingLinks.bareSkinCo);
	// Playwright can't stop the first request of a tab WebKit opens
	// itself, so the new tab opens a file of this site rather than Square.
	await link.evaluate((element) => {
		element.setAttribute("href", "/robots.txt");
	});
	const tab = context.waitForEvent("page");
	await page.keyboard.press("ControlOrMeta+Enter");
	// The link really opened, in a tab of its own.
	await (await tab).waitForURL((url) => url.pathname === "/robots.txt");
	expect(new URL(page.url()).pathname).toBe("/");
	await expect(card).toHaveAttribute("open", "");
	await expect(link).toBeFocused();
});

// Following a studio's link in this tab closes its card as the page is
// left, with focus back on its button, ready for the visitor's return.
// Control+Enter follows a link in the same tab too on a Mac, which a plain
// link shows first. Playwright keeps no back/forward cache, so a listener
// added after the app's notes what the card was like as the page went.
// The link leads to a file of this site in Square's place: WebKit can lose
// what a page stores as it leaves for another site.
for (const keys of ["Enter", "Control+Enter"]) {
	test(`a Book link followed in this tab with ${keys} closes its card as the page is left`, async ({
		page,
		browserName,
		isMobile,
	}) => {
		test.skip(isMobile, "The computer projects cover both engines.");
		await openPage(page, "/");
		if (keys !== "Enter") {
			await page.evaluate(() => {
				const control = document.createElement("a");
				control.id = "control-link";
				control.href = "/robots.txt";
				control.textContent = "Control";
				document.body.append(control);
			});
			await page.locator("#control-link").press(keys);
			const followed = await page
				.waitForURL((url) => url.pathname === "/robots.txt", {
					timeout: 5000,
				})
				.then(
					() => true,
					() => false,
				);
			test.skip(
				!followed,
				`${keys} doesn't follow a link in this tab here.`,
			);
			await page.goBack();
			await waitForApp(page);
		}
		await page.evaluate(() => {
			addEventListener("pagehide", () => {
				const details = document.querySelector("main details");
				sessionStorage.setItem(
					"card-as-left",
					JSON.stringify({
						open: details?.hasAttribute("open"),
						onItsButton:
							document.activeElement ===
							details?.querySelector("summary"),
					}),
				);
			});
		});
		const summary = page.getByRole("main").locator("summary");
		await summary.press("Enter");
		await page.keyboard.press(nextKey(browserName));
		const link = summary.locator("xpath=..").getByRole("link").nth(0);
		await expect(link).toBeFocused();
		await expect(link).toHaveAttribute("href", bookingLinks.bareSkinCo);
		await link.evaluate((element) => {
			element.setAttribute("href", "/robots.txt");
		});
		await page.keyboard.press(keys);
		await page.waitForURL((url) => url.pathname === "/robots.txt");
		// The same site, so the same storage.
		const asLeft = await page.evaluate(() =>
			sessionStorage.getItem("card-as-left"),
		);
		expect(JSON.parse(asLeft ?? "null")).toEqual({
			open: false,
			onItsButton: true,
		});
	});
}

// Firefox brings a page back from its back/forward cache with focus on
// the link the visitor followed, inside the closed card. Playwright keeps
// no such cache, and Chromium and WebKit drop focus from a hidden link, so
// this sets that state up by hand: the page says the link has focus, then
// comes back from the cache.
test("a card restored from the cache gives focus back to its button", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "The computer projects cover both engines.");
	await openPage(page, "/");
	const onItsButton = await page.evaluate(async () => {
		const details =
			document.querySelector<HTMLDetailsElement>("main details");
		const summary = details?.querySelector("summary");
		const link = details?.querySelector("a");
		if (details?.open !== false || !summary || !link) {
			return "no closed card with a link";
		}
		Object.defineProperty(document, "activeElement", {
			configurable: true,
			get: () => link,
		});
		dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
		// Two frames: the app moves focus on the first.
		await new Promise((resolve) => {
			requestAnimationFrame(() => {
				requestAnimationFrame(resolve);
			});
		});
		Reflect.deleteProperty(document, "activeElement");
		return document.activeElement === summary;
	});
	expect(onItsButton).toBe(true);
});

// Focus anywhere else stays where it was: a page back from the cache
// doesn't pull it to a Book button.
test("a page restored from the cache leaves focus outside the cards alone", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "The computer projects cover both engines.");
	await openPage(page, "/");
	const elsewhere = page.getByRole("contentinfo").locator("a[hreflang]");
	await elsewhere.focus();
	await page.evaluate(async () => {
		dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
		await new Promise((resolve) => {
			requestAnimationFrame(() => {
				requestAnimationFrame(resolve);
			});
		});
	});
	await expect(elsewhere).toBeFocused();
});

test("a press outside closes a Book card", async ({ page, browserName }) => {
	test.skip(
		browserName !== "chromium",
		"Playwright's WebKit misplaces mouse clicks on macOS 26.",
	);
	await openPage(page, "/");
	const summary = page.getByRole("main").locator("summary");
	await summary.press("Enter");
	const card = summary.locator("xpath=..");
	await expect(card).toHaveAttribute("open", "");
	await page.mouse.click(5, 5);
	await expect(card).not.toHaveAttribute("open");
});

const cardKinds = ["Book", "social"] as const;
type CardKind = (typeof cardKinds)[number];

/**
 * Opens the hero's Book card or the footer's Instagram card from the
 * keyboard, and returns the card and a way to tell whether it's open.
 */
async function openCard(page: Page, kind: CardKind) {
	if (kind === "Book") {
		const summary = page.getByRole("main").locator("summary");
		const details = summary.locator("xpath=..");
		await summary.press("Enter");
		await expect(details).toHaveAttribute("open", "");
		return {
			card: details,
			isOpen: async () => (await details.getAttribute("open")) !== null,
		};
	}
	const button = page
		.getByRole("contentinfo")
		.getByRole("button", { name: "Instagram", exact: false });
	await button.press("Enter");
	await expect(button).toHaveAttribute("aria-expanded", "true");
	const id = (await button.getAttribute("aria-controls")) ?? "";
	return {
		card: page.locator(`[id="${id}"]`),
		isOpen: async () =>
			(await button.getAttribute("aria-expanded")) === "true",
	};
}

/**
 * A spot to tap that's clear of the card and of every link and button by
 * 48px, on the screen and below the fixed header. Browsers move a tap onto
 * a control within a finger's reach, so a tap just beside the card could
 * land on one of its links.
 */
async function pointOutside(card: Locator) {
	const point = await card.evaluate((cardElement) => {
		const reach = 48;
		const header =
			document.querySelector("header > div")?.getBoundingClientRect()
				.bottom ?? 0;
		const avoid = [
			cardElement,
			...document.querySelectorAll("a, button, summary"),
		]
			.map((element) => element.getBoundingClientRect())
			.filter((box) => box.width > 0 && box.height > 0);
		for (let y = innerHeight - reach; y > header + reach; y -= 10) {
			for (let x = reach; x < innerWidth - reach; x += 10) {
				const isClear = avoid.every(
					(box) =>
						x < box.left - reach ||
						x > box.right + reach ||
						y < box.top - reach ||
						y > box.bottom + reach,
				);
				if (
					isClear &&
					document.elementFromPoint(x, y)?.closest("[inert]") === null
				) {
					return { x, y };
				}
			}
		}
		return null;
	});
	expect(
		point,
		"There's no clear spot to tap outside the card.",
	).not.toBeNull();
	return point ?? { x: 0, y: 0 };
}

/** How far to swipe: up at the hero, so the page scrolls down, and down at the footer. */
const swipeDistance = { Book: -250, social: 250 } satisfies Record<
	CardKind,
	number
>;

test.describe("on a touch screen", () => {
	test.skip(({ hasTouch }) => !hasTouch, "These tap the screen.");

	for (const kind of cardKinds) {
		test(`a tap outside closes the ${kind} card`, async ({ page }) => {
			await openPage(page, "/");
			const { card, isOpen } = await openCard(page, kind);
			const outside = await pointOutside(card);
			await page.touchscreen.tap(outside.x, outside.y);
			await expect.poll(isOpen).toBe(false);
		});
	}

	// A swipe that scrolls the page starts with the same touch as a tap,
	// but never becomes a click. Only a click or tap outside closes a card,
	// so a visitor can scroll to see all of it.
	test.describe("in Chromium", () => {
		test.skip(
			({ browserName }) => browserName !== "chromium",
			"Only Chromium can send a real swipe, through its DevTools protocol.",
		);

		for (const kind of cardKinds) {
			test(`a swipe that scrolls leaves the ${kind} card open`, async ({
				page,
			}) => {
				await openPage(page, "/");
				const { card, isOpen } = await openCard(page, kind);
				const start = await pointOutside(card);
				const before = await page.evaluate(() => scrollY);
				const session = await page.context().newCDPSession(page);
				await session.send("Input.synthesizeScrollGesture", {
					x: start.x,
					y: start.y,
					yDistance: swipeDistance[kind],
					gestureSourceType: "touch",
					speed: 800,
				});
				await session.detach();
				await expect
					.poll(
						() =>
							page.evaluate(
								(from) => Math.abs(scrollY - from),
								before,
							),
						{ message: "The swipe didn't scroll the page." },
					)
					.toBeGreaterThan(50);
				expect(await isOpen()).toBe(true);
			});
		}
	});
});

/** How the hero's Book card looks on the first frame it's open. */
type FirstFrame = { opacity: number; transitions: string[] };

/**
 * Opens the hero's Book card with Enter and describes its first open
 * frame, then closes it again with Escape. The card isn't looked at until
 * it opens: in Chromium, reading a closed card's style would work out its
 * closed state, which could make it unfold when visitors' doesn't.
 */
async function openAndWatch(page: Page) {
	const summary = page.getByRole("main").locator("summary");
	const firstFrame = page.evaluate(
		() =>
			new Promise<FirstFrame>((resolve) => {
				// Only a transition that starts from now on is this open's: one
				// left running from the last open isn't an unfold.
				const armedAt = Number(document.timeline.currentTime ?? 0);
				const details = document.querySelector("main details");
				const frame = () => {
					const card = details?.querySelector(":scope > div");
					if (
						!(details instanceof HTMLDetailsElement) ||
						!details.open ||
						!(card instanceof HTMLElement)
					) {
						requestAnimationFrame(frame);
						return;
					}
					resolve({
						opacity: Number(getComputedStyle(card).opacity),
						transitions: card
							.getAnimations()
							.filter(
								(animation) =>
									animation.startTime === null ||
									Number(animation.startTime) >= armedAt,
							)
							.map((animation) =>
								animation instanceof CSSTransition
									? animation.transitionProperty
									: "",
							)
							.toSorted(),
					});
				};
				requestAnimationFrame(frame);
			}),
	);
	await summary.press("Enter");
	const frame = await firstFrame;
	await page.keyboard.press("Escape");
	await expect(summary.locator("xpath=..")).not.toHaveAttribute("open");
	return frame;
}

// The config turns motion off, so the audits see cards fully open. This
// checks the unfold itself, on a computer in each engine.
test.describe("with motion", () => {
	test.use({ reducedMotion: "no-preference" });
	test.skip(
		({ isMobile }) => isMobile,
		"The computer projects cover both engines.",
	);

	test("a Book card unfolds every time it opens", async ({ page }) => {
		await openPage(page, "/");
		// Opened three times in a row: a browser that kept the card's style
		// while it was closed would unfold it once at most.
		const unfolding = {
			transitions: ["clip-path", "opacity"],
			opacity: expect.any(Number),
		};
		const first = await openAndWatch(page);
		const second = await openAndWatch(page);
		const third = await openAndWatch(page);
		expect([first, second, third]).toEqual([
			unfolding,
			unfolding,
			unfolding,
		]);
		// Each starts out nearly see-through, so it really is unfolding.
		expect(
			Math.max(first.opacity, second.opacity, third.opacity),
		).toBeLessThan(0.5);
	});
});
