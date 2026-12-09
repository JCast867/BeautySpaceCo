import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { namePattern, withoutAccents } from "../../prerender/names.ts";
import {
	announced,
	namesCherryGlowFirst,
	namesIn,
	reversedNodes,
	reversedSentences,
	studioNames,
} from "../billing.mts";
import {
	enterState,
	openPage,
	otherStudioOn,
	pageStates,
	sitePages,
	statesFor,
} from "./pages.mts";

// Wherever both studios appear, Bare Skin Co comes first, as browsers lay
// the page out at each screen size and as a screen reader announces it,
// with each menu and card in turn open:
// - each line and sentence the page shows, its lines as CSS breaks them;
// - each list, card and group in the accessibility tree, with the names the
//   browser computes, from aria-label, alt text or title;
// - each row or column of items, one studio each, in the order the layout
//   shows them, so a reversed flex row counts.
// src/tests/equalBilling.test.mts checks the HTML the build writes,
// including what no state shows, like the head. A studio's own page never
// names the other studio at all.

type State = Parameters<typeof enterState>[1];

/** The social cards for TikTok, which are like Instagram's. */
const tiktokCards: State[] = [
	{
		...pageStates.headerSocialCard,
		name: "with a header TikTok card open",
		trigger: (page) =>
			page
				.getByRole("banner")
				.getByRole("button", { name: "TikTok", exact: false }),
	},
	{
		...pageStates.footerSocialCard,
		name: "with a footer TikTok card open",
		trigger: (page) =>
			page
				.getByRole("contentinfo")
				.getByRole("button", { name: "TikTok", exact: false }),
	},
];

/**
 * What a part of the page shows, line by line as CSS breaks it, and what a
 * screen reader announces there: Playwright's outline of the accessibility
 * tree, without addresses. Names match in any case, so copy set in capitals
 * counts.
 */
async function read(part: Locator) {
	// oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- Playwright's innerText breaks lines as CSS lays them out, which textContent ignores
	const shown = await part.innerText();
	const outline = announced(await part.ariaSnapshot());
	return { shown, outline };
}

/**
 * The text a part of the page shows: its text in elements that are
 * visible and not fully transparent. innerText keeps transparent text.
 */
async function visibleText(part: Locator) {
	return part.evaluate((root) => {
		const texts: string[] = [];
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		while (walker.nextNode() !== null) {
			const shown = walker.currentNode.parentElement?.checkVisibility({
				opacityProperty: true,
				visibilityProperty: true,
			});
			if (shown === true) {
				texts.push(walker.currentNode.textContent ?? "");
			}
		}
		return texts.join(" ");
	});
}

/** The lines of a text that say one of these names, as the build matches them. */
function linesNaming(said: string, names: readonly string[]) {
	return said
		.split("\n")
		.filter((line) =>
			names.some((name) =>
				namePattern(withoutAccents(name)).test(withoutAccents(line)),
			),
		);
}

/** What a state opens: the card or menu its control opens, or the page at rest. */
async function openedBy(page: Page, state: State) {
	if (state.trigger === undefined) {
		return page.locator("body");
	}
	const trigger = state.trigger(page);
	if (state.opens === "details") {
		return trigger.locator("xpath=..");
	}
	const id = (await trigger.getAttribute("aria-controls")) ?? "";
	return page.locator(`[id="${id}"]`);
}

/**
 * The groups whose items each name one studio, where the item the layout
 * shows first doesn't name Bare Skin Co: rows from the top, each row from
 * the left, at this screen size. An item's name comes from its text or its
 * labels.
 */
async function shownOutOfOrder(page: Page) {
	return page.evaluate(
		({ source, flags }) => {
			const names = new RegExp(source, flags);
			// Everything here runs in the page, which gets this function's
			// text alone, so its helpers live inside it.
			// oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function to the page on its own
			const isShown = (element: Element) =>
				element.checkVisibility({
					opacityProperty: true,
					visibilityProperty: true,
				});
			// Labels count only where they show, so a hidden part can't
			// make an item seem to name the other studio too.
			const studioOf = (element: Element) => {
				const labels = [element, ...element.querySelectorAll("*")]
					.filter(
						(labelled) => labelled === element || isShown(labelled),
					)
					.map(
						(labelled) =>
							labelled.getAttribute("aria-label") ??
							labelled.getAttribute("alt") ??
							labelled.getAttribute("title") ??
							"",
					);
				const said = [
					// oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- innerText leaves out what CSS hides, which textContent keeps
					element instanceof HTMLElement ? element.innerText : "",
					...labels,
				].join(" ");
				const studios = new Set(
					Array.from(said.matchAll(names), ([name]) =>
						name.toLowerCase().startsWith("bare")
							? "bare"
							: "cherry",
					),
				);
				return studios.size === 1 ? [...studios][0] : undefined;
			};
			// The items a group lays out: its children, and through a
			// wrapper with no box of its own (display: contents), that
			// wrapper's children.
			const laidOut = (parent: Element): Element[] =>
				[...parent.children].flatMap((child) => {
					if (getComputedStyle(child).display === "contents") {
						return laidOut(child);
					}
					return isShown(child) ? [child] : [];
				});
			const out: string[] = [];
			for (const group of document.body.querySelectorAll("*")) {
				const items = laidOut(group).flatMap((child) => {
					const studio = studioOf(child);
					return studio === undefined
						? []
						: [{ studio, box: child.getBoundingClientRect() }];
				});
				if (new Set(items.map(({ studio }) => studio)).size > 1) {
					items.sort((a, b) =>
						a.box.top < b.box.bottom && b.box.top < a.box.bottom
							? a.box.left - b.box.left
							: a.box.top - b.box.top,
					);
					if (items[0]?.studio !== "bare") {
						out.push(
							`<${group.tagName.toLowerCase()} class="${group.getAttribute("class") ?? ""}">`,
						);
					}
				}
			}
			return out;
		},
		{ source: studioNames.source, flags: studioNames.flags },
	);
}

test("names set in capitals, by CSS or by hand, are read too", async ({
	page,
}) => {
	await page.setContent(
		[
			'<p style="text-transform: uppercase">Brows by Cherry Glow Studio and Bare Skin Co</p>',
			"<p>WAXING BY CHERRY GLOW STUDIO AND BARE SKIN CO</p>",
		].join(""),
	);
	const { shown } = await read(page.locator("body"));
	expect(reversedSentences(shown, "en")).toHaveLength(2);
});

test("a row the layout shows reversed is caught", async ({ page }) => {
	await page.setContent(
		'<ul style="display: flex; flex-direction: row-reverse; list-style: none"><li>Bare Skin Co</li><li>Cherry Glow Studio</li></ul>',
	);
	expect(await shownOutOfOrder(page)).toEqual(['<ul class="">']);
});

// Through items with no box of their own, and with a hidden part that
// names the other studio.
test("a reversed row is caught through boxless items and hidden labels", async ({
	page,
}) => {
	await page.setContent(
		[
			'<ul class="contents" style="display: flex; list-style: none">',
			'<li style="display: contents"><a href="/b" style="order: 2">Bare Skin Co</a></li>',
			'<li style="display: contents"><a href="/c" style="order: 1">Cherry Glow Studio</a></li>',
			"</ul>",
			'<ul class="hidden-label" style="display: flex; flex-direction: row-reverse; list-style: none">',
			'<li>Bare Skin Co<span title="Cherry Glow Studio" style="display: none"></span></li>',
			"<li>Cherry Glow Studio</li>",
			"</ul>",
		].join(""),
	);
	expect(await shownOutOfOrder(page)).toEqual([
		'<ul class="contents">',
		'<ul class="hidden-label">',
	]);
});

test("fully transparent text doesn't count as shown", async ({ page }) => {
	await page.setContent(
		'<ul><li>Bare Skin Co</li><li style="opacity: 0">Cherry Glow Studio</li></ul>',
	);
	expect(namesIn(await visibleText(page.locator("body")))).toEqual([
		"Bare Skin Co",
	]);
});

test("a name a phone shows on one line counts there, not where a wider screen breaks it", async ({
	page,
	isMobile,
}) => {
	test.skip(isMobile, "The computer projects cover both engines.");
	await page.setContent(
		'<style>@media (width >= 64rem) { .lg-block { display: block } }</style><p><span class="lg-block">Cherry Glow</span> <span class="lg-block">Studio</span></p>',
	);
	await page.setViewportSize({ width: 390, height: 800 });
	const narrow = await read(page.locator("body"));
	expect(linesNaming(narrow.shown, ["Cherry Glow Studio"])).toHaveLength(1);
	await page.setViewportSize({ width: 1280, height: 800 });
	const wide = await read(page.locator("body"));
	expect(linesNaming(wide.shown, ["Cherry Glow Studio"])).toEqual([]);
});

// A studio's own page is hers alone, as each screen size draws it: no line
// it shows, and nothing a screen reader announces, names the other studio
// or waxer. The build's check reads the HTML at its narrowest and widest.
for (const sitePage of sitePages.filter(({ kind }) => kind === "studio")) {
	const others = otherStudioOn(sitePage.path);
	test.describe(sitePage.name, () => {
		test.beforeEach(async ({ page }) => {
			await openPage(page, sitePage.path);
		});

		for (const state of statesFor(sitePage)) {
			test(`names no other studio, ${state.name}`, async ({ page }) => {
				await enterState(page, state);
				const { shown, outline } = await read(page.locator("body"));
				expect(others.length).toBeGreaterThan(0);
				expect(linesNaming(`${shown}\n${outline}`, others)).toEqual([]);
			});
		}
	});
}

for (const sitePage of sitePages.filter(({ kind }) => kind !== "studio")) {
	// The social cards are the same on every page, so the home pages cover
	// both networks'. A not-found page has its own menus and Book cards.
	const states =
		sitePage.kind === "home"
			? [...statesFor(sitePage), ...tiktokCards]
			: [...statesFor(sitePage), pageStates.mobileMenu];

	test.describe(sitePage.name, () => {
		test.beforeEach(async ({ page }) => {
			await openPage(page, sitePage.path);
		});

		for (const state of states) {
			// The page names both studios, in what it shows and in what a
			// screen reader announces, and so does what a state opens. A
			// not-found page with nothing open may name neither: today its
			// text names none, and only its photo's alt text names both.
			const counts =
				sitePage.kind === "not-found" && state.trigger === undefined
					? [0, 2]
					: [2];
			test(`names Bare Skin Co first, ${state.name}`, async ({
				page,
			}) => {
				await enterState(page, state);
				const { shown, outline } = await read(page.locator("body"));
				const visible = await visibleText(page.locator("body"));
				expect(counts).toContain(new Set(namesIn(visible)).size);
				expect(counts).toContain(new Set(namesIn(outline)).size);
				expect(
					reversedSentences(shown, sitePage.language),
					"what the page shows",
				).toEqual([]);
				expect(
					reversedNodes(outline),
					"what a screen reader announces",
				).toEqual([]);
				expect(namesCherryGlowFirst(outline)).toBe(false);
				expect(
					await shownOutOfOrder(page),
					"the order the layout shows",
				).toEqual([]);
				// What this state opens names both, and what it shows, read
				// as a whole, names Bare Skin Co first.
				const openedPart = await openedBy(page, state);
				const opened = await read(openedPart);
				const openedShows = await visibleText(openedPart);
				expect(counts).toContain(new Set(namesIn(opened.outline)).size);
				expect(counts).toContain(new Set(namesIn(openedShows)).size);
				expect(namesCherryGlowFirst(openedShows)).toBe(false);
			});
		}
	});
}
