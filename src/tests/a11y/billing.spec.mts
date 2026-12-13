import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { bookingLinks, socialLinks } from "../../config/site.ts";
import {
	namePattern,
	studioPattern,
	withoutAccents,
} from "../../prerender/names.ts";
import {
	announced,
	namesCherryGlowFirst,
	namesIn,
	reversedNodes,
	reversedSentences,
	sitePageTag,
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

/** Each studio's profile on a network, Bare Skin Co first. */
function profilesOn(network: "instagram" | "tiktok") {
	return Object.values(socialLinks).map((profiles) => profiles[network]);
}

/**
 * The links a state opens to show, by address: both studios' Square sites
 * in a Book card, their profiles on its network in a social card, and all
 * four profiles in the mobile menu.
 */
function linksOf(state: State): readonly string[] {
	if (state === pageStates.mobileMenu) {
		return [...profilesOn("instagram"), ...profilesOn("tiktok")];
	}
	if (tiktokCards.includes(state)) {
		return profilesOn("tiktok");
	}
	if (
		state === pageStates.headerSocialCard ||
		state === pageStates.footerSocialCard
	) {
		return profilesOn("instagram");
	}
	return state.opens === "details" ? Object.values(bookingLinks) : [];
}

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
 * Runs a check with what the eye can't see of the page hidden: each fully
 * transparent box, and everything in it, gets visibility: hidden, which
 * innerText and checkVisibility respect (innerText keeps transparent text
 * otherwise), even where a part inside says visibility: visible. A wrapper
 * with no box of its own (display: contents) paints no opacity, so it's
 * never transparent itself. Afterwards each element gets back exactly the
 * style attribute it had, or none.
 */
async function withoutTransparent<Result>(
	page: Page,
	check: () => Promise<Result>,
) {
	await page.evaluate(() => {
		const hidden = new Map<HTMLElement | SVGElement, string | null>();
		for (const element of document.querySelectorAll("*")) {
			const style = getComputedStyle(element);
			if (style.display !== "contents" && Number(style.opacity) === 0) {
				for (const part of [
					element,
					...element.querySelectorAll("*"),
				]) {
					if (
						(part instanceof HTMLElement ||
							part instanceof SVGElement) &&
						!hidden.has(part)
					) {
						hidden.set(part, part.getAttribute("style"));
					}
				}
			}
		}
		for (const part of hidden.keys()) {
			part.style.setProperty("visibility", "hidden", "important");
			// A visibility transition would keep it visible for a while.
			part.style.setProperty("transition", "none", "important");
		}
		Reflect.set(globalThis, Symbol.for("billing.hidden"), hidden);
	});
	try {
		return await check();
	} finally {
		await page.evaluate(() => {
			const hidden: unknown = Reflect.get(
				globalThis,
				Symbol.for("billing.hidden"),
			);
			if (hidden instanceof Map) {
				for (const [part, style] of hidden) {
					if (part instanceof Element && typeof style === "string") {
						part.setAttribute("style", style);
					} else if (part instanceof Element) {
						// Browsers write a style set through .style to the
						// attribute only once something reads it; removed
						// before that, it comes back as style="".
						part.getAttribute("style");
						part.removeAttribute("style");
					}
				}
			}
			Reflect.deleteProperty(globalThis, Symbol.for("billing.hidden"));
		});
	}
}

/**
 * What a part of the page shows, line by line as CSS breaks it: its
 * innerText, without what's fully transparent. A wrapper with no box of
 * its own (display: contents) shows its text like any other element.
 */
async function shownText(part: Locator) {
	// oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- innerText breaks lines as CSS lays them out and skips hidden text, which textContent doesn't
	return withoutTransparent(part.page(), async () => part.innerText());
}

/**
 * Why a pointer can't reach each of these links in a part of the page, one
 * line a link, by its address: it's missing, isn't drawn, or isn't visible
 * (hidden, or fully transparent, or in a box that is, as withoutTransparent
 * reads the page); a box that hides what overflows one way, and that a
 * visitor can't scroll that way (overflow: hidden or clip, or a locked
 * page, whose view is the screen), keeps it out of view; or, where it
 * shows, the pointer finds something else, as when a card is clipped away
 * (clip-path) or covered, even by a transparent box, which still takes a
 * pointer's hits.
 *
 * Each link is tried where it is, then with the boxes a visitor can scroll
 * that move it, and only those, scrolled at once (smooth scrolling aside):
 * the boxes that hold it, up to the page, unless a fixed box on the way is
 * held by the screen. Each box keeps it where it is, or puts it at the
 * middle, the end or the start of its view down, and, if it scrolls
 * across, where it is, at the nearest edge, the middle, the end or the
 * start across, every box's way with every other's, so nested menus can
 * each keep it clear of their own sticky parts. A box a transform shrinks
 * or turns over scrolls in its own units and direction. The pointer probes
 * several points of the part of the link that can show, inside the screen
 * and the clipping edge of each box that holds it, so a sticky header over
 * one spot doesn't count. A link with no box of its own (display:
 * contents) shows where what it holds does. Everything is scrolled back
 * after.
 */
async function unreachableLinks(part: Locator, hrefs: readonly string[]) {
	return part.evaluate((root, wanted) => {
		type Place = { down: string; across: string };
		type Axis = "x" | "y";
		// Whether a visitor can scroll a box along an axis: the page itself,
		// unless its root, or its body standing in for it, hides what
		// overflows; any other box only if it scrolls.
		const scrollable = (box: Element, axis: Axis) => {
			const overflow = (element: Element) =>
				getComputedStyle(element)[
					axis === "y" ? "overflowY" : "overflowX"
				];
			if (box === document.scrollingElement) {
				const page = overflow(document.documentElement);
				const body = overflow(document.body);
				return (
					!["clip", "hidden"].includes(page) &&
					!(page === "visible" && ["clip", "hidden"].includes(body))
				);
			}
			return ["auto", "overlay", "scroll"].includes(overflow(box));
		};
		// How far to scroll along one axis to put a link, from one edge to
		// the other, where a way asks within a view: its middle, end or
		// start there, or its nearest edge if it's out of view; "here"
		// leaves it where it is.
		// oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function to the page on its own
		const distance = (
			way: string,
			[from, to]: readonly [number, number],
			[viewFrom, viewTo]: readonly [number, number],
		) => {
			if (way === "center") {
				return (from + to - viewFrom - viewTo) / 2;
			}
			if (way === "end") {
				return to - viewTo;
			}
			if (way === "start") {
				return from - viewFrom;
			}
			if (way === "nearest" && from < viewFrom) {
				return from - viewFrom;
			}
			if (way === "nearest" && to > viewTo) {
				return to - viewTo;
			}
			return 0;
		};
		// A box's view, the part of the screen its content shows in, inside
		// its borders and scrollbars, and how much a transform, its own or
		// a box's around it, shrinks or grows it. The page's is the screen.
		// oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function to the page on its own
		const viewOf = (box: Element) => {
			if (box === document.scrollingElement) {
				return {
					view: new DOMRect(0, 0, innerWidth, innerHeight),
					scaleX: 1,
					scaleY: 1,
				};
			}
			const rect = box.getBoundingClientRect();
			const scaleX =
				box instanceof HTMLElement && box.offsetWidth > 0
					? rect.width / box.offsetWidth
					: 1;
			const scaleY =
				box instanceof HTMLElement && box.offsetHeight > 0
					? rect.height / box.offsetHeight
					: 1;
			return {
				view: new DOMRect(
					rect.left + box.clientLeft * scaleX,
					rect.top + box.clientTop * scaleY,
					box.clientWidth * scaleX,
					box.clientHeight * scaleY,
				),
				scaleX,
				scaleY,
			};
		};
		// The rectangles a link is drawn in: one a line of it, or, for one
		// with no box of its own, those of what it holds.
		// oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function to the page on its own
		const rectsOf = (link: Element) => {
			if (getComputedStyle(link).display !== "contents") {
				return [...link.getClientRects()];
			}
			const range = document.createRange();
			range.selectNodeContents(link);
			return [...range.getClientRects()].filter(
				(rect) => rect.width > 0 && rect.height > 0,
			);
		};
		// Where a link is drawn, as one rectangle around all of it.
		const boundsOf = (link: Element) => {
			const rects = rectsOf(link);
			if (rects.length === 0) {
				return link.getBoundingClientRect();
			}
			const left = Math.min(...rects.map((rect) => rect.left));
			const top = Math.min(...rects.map((rect) => rect.top));
			const right = Math.max(...rects.map((rect) => rect.right));
			const bottom = Math.max(...rects.map((rect) => rect.bottom));
			return new DOMRect(left, top, right - left, bottom - top);
		};
		// Which way scrolling a box moves a link on the screen, along an
		// axis: 1 as usual, as scrolling down moves it up, or -1 where a
		// transform turns the box over. Told by scrolling the box a little
		// and back; a link that doesn't move then, as one stuck in place
		// by position: sticky, counts as usual.
		const directionOf = (box: Element, link: Element, axis: Axis) => {
			const offset = () =>
				axis === "y" ? box.scrollTop : box.scrollLeft;
			const where = () => {
				const rect = boundsOf(link);
				return axis === "y" ? rect.top : rect.left;
			};
			const by = (amount: number) => {
				box.scrollBy(
					axis === "y"
						? { top: amount, behavior: "instant" }
						: { left: amount, behavior: "instant" },
				);
			};
			const startOffset = offset();
			const startWhere = where();
			by(20);
			if (offset() === startOffset) {
				by(-20);
			}
			const moved = offset() - startOffset;
			const shifted = where() - startWhere;
			box.scrollTo(
				axis === "y"
					? { top: startOffset, behavior: "instant" }
					: { left: startOffset, behavior: "instant" },
			);
			return moved !== 0 && Math.sign(shifted) === Math.sign(moved)
				? -1
				: 1;
		};
		// Where a box can put a link, each way on its own: where it is, then
		// each way down, and across, as far as it has anything to scroll
		// each way. Where it is comes first.
		const downs = ["here", "center", "end", "start"];
		const acrosses = ["here", "nearest", "center", "end", "start"];
		const here: Place = { down: "here", across: "here" };
		const everyWay = downs.flatMap((down) =>
			acrosses.map((across) => ({ down, across })),
		);
		const placesIn = (box: Element): Place[] => {
			const down =
				scrollable(box, "y") && box.scrollHeight > box.clientHeight;
			const across =
				scrollable(box, "x") && box.scrollWidth > box.clientWidth;
			return (down ? downs : ["here"]).flatMap((way) =>
				(across ? acrosses : ["here"]).map((acrossWay) => ({
					down: way,
					across: acrossWay,
				})),
			);
		};
		// Each box's ways with every other box's, the innermost box's
		// changing fastest, up to 512 tries a link, then every box taking
		// the same way, for nested boxes past that.
		const triesFor = (scrollers: readonly Element[]): Place[][] => {
			const options = scrollers.map(placesIn);
			const count = options.reduce(
				(total, places) => total * places.length,
				1,
			);
			const mixed = Array.from(
				{ length: Math.min(count, 512) },
				(_, index) => {
					let rest = index;
					return options.map((places) => {
						const place = places[rest % places.length] ?? here;
						rest = Math.floor(rest / places.length);
						return place;
					});
				},
			);
			return count > 512
				? [
						...mixed,
						...everyWay.map((place) => scrollers.map(() => place)),
					]
				: mixed;
		};
		// Whether a box holds an absolutely or fixed positioned one inside
		// it, as its containing block: a positioned box holds absolute ones,
		// and a box with a transform of any kind, a filter, containment or
		// a 3D context holds both.
		// oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function to the page on its own
		const holds = (box: Element, position: string) => {
			const style = getComputedStyle(box);
			return (
				style.display !== "contents" &&
				((position === "absolute" && style.position !== "static") ||
					style.transform !== "none" ||
					style.translate !== "none" ||
					style.rotate !== "none" ||
					style.scale !== "none" ||
					style.perspective !== "none" ||
					style.transformStyle === "preserve-3d" ||
					style.filter !== "none" ||
					(style.backdropFilter || "none") !== "none" ||
					/\b(?:content|layout|paint|strict)\b/u.test(
						style.contain,
					) ||
					style.contentVisibility === "auto" ||
					/\b(?:backdrop-filter|contain|filter|perspective|rotate|scale|transform|transform-style|translate)\b/u.test(
						style.willChange,
					) ||
					style.containerType !== "normal")
			);
		};
		// The box that holds an element: its parent, or, for one positioned
		// absolutely or fixed, the nearest box that holds those, or none, if
		// the page or the screen does.
		const holderOf = (element: Element) => {
			const position = getComputedStyle(element).position;
			let holder = element.parentElement;
			if (position !== "absolute" && position !== "fixed") {
				return holder;
			}
			while (holder !== null && !holds(holder, position)) {
				holder = holder.parentElement;
			}
			return holder;
		};
		// The boxes that hold a link, in turn, up to the page's root,
		// unless a fixed box on the way has none, and the screen holds it.
		// Scrolling only these moves the link, and only these clip it.
		const holdersOf = (link: Element) => {
			const holders: Element[] = [];
			for (
				let holder = holderOf(link);
				holder !== null;
				holder = holderOf(holder)
			) {
				holders.push(holder);
			}
			return holders;
		};
		// The displays that make no box that clips what it holds: inline
		// text, a box that's none of its own, and a table's rows, row
		// groups and columns, which overflow doesn't apply to.
		const nonClipping = new Set([
			"contents",
			"inline",
			"table-column",
			"table-column-group",
			"table-footer-group",
			"table-header-group",
			"table-row",
			"table-row-group",
		]);
		// The edges a box clips what overflows it at: its view, or, for
		// overflow: clip, the box overflow-clip-margin names (its padding
		// box unless it says content-box or border-box), grown by its
		// length.
		const clipEdgesOf = (box: Element, axis: Axis) => {
			const { view, scaleX, scaleY } = viewOf(box);
			const style = getComputedStyle(box);
			const [from, to] =
				axis === "y"
					? [view.top, view.bottom]
					: [view.left, view.right];
			if (style[axis === "y" ? "overflowY" : "overflowX"] !== "clip") {
				return [from, to] as const;
			}
			const scale = axis === "y" ? scaleY : scaleX;
			// WebKit has no overflow-clip-margin: it clips at the padding box.
			const margin = style.getPropertyValue("overflow-clip-margin");
			const length = Number(/(-?[\d.]+)px/u.exec(margin)?.[1] ?? 0);
			const [startSide, endSide] =
				axis === "y"
					? (["Top", "Bottom"] as const)
					: (["Left", "Right"] as const);
			let grow = length;
			let startGrow = 0;
			let endGrow = 0;
			if (margin.includes("content-box")) {
				startGrow = -Number(
					style[`padding${startSide}`].replace("px", ""),
				);
				endGrow = -Number(style[`padding${endSide}`].replace("px", ""));
			} else if (margin.includes("border-box")) {
				startGrow = Number(
					style[`border${startSide}Width`].replace("px", ""),
				);
				endGrow = Number(
					style[`border${endSide}Width`].replace("px", ""),
				);
			}
			grow *= scale;
			return [
				from - (startGrow * scale + grow),
				to + (endGrow * scale + grow),
			] as const;
		};
		// The boxes that clip a link, each way they hide what overflows: the
		// ones that hold it, so a fixed or absolute box escapes the boxes
		// between it and its holder, and that clip at all. The page's root
		// and body clip with the screen, as the page.
		const clippersOf = (holders: readonly Element[]) =>
			holders.flatMap((box) => {
				if (box === document.documentElement || box === document.body) {
					return [];
				}
				const style = getComputedStyle(box);
				const x = style.overflowX !== "visible";
				const y = style.overflowY !== "visible";
				return !nonClipping.has(style.display) && (x || y)
					? [{ box, x, y }]
					: [];
			});
		// The parts of a link that can show: each line of it, cut to the
		// screen and to the clipping edges of each box that clips it.
		const visibleParts = (
			link: Element,
			clippers: ReturnType<typeof clippersOf>,
		) =>
			rectsOf(link).flatMap((rect) => {
				let left = Math.max(rect.left, 0);
				let top = Math.max(rect.top, 0);
				let right = Math.min(rect.right, innerWidth);
				let bottom = Math.min(rect.bottom, innerHeight);
				for (const { box, x, y } of clippers) {
					if (x) {
						const [from, to] = clipEdgesOf(box, "x");
						left = Math.max(left, from);
						right = Math.min(right, to);
					}
					if (y) {
						const [from, to] = clipEdgesOf(box, "y");
						top = Math.max(top, from);
						bottom = Math.min(bottom, to);
					}
				}
				return right > left && bottom > top
					? [new DOMRect(left, top, right - left, bottom - top)]
					: [];
			});
		// Scrolls each box to its way, innermost first, in the box's own
		// units and direction, then probes the middle and four points
		// around it of each part of the link that shows.
		const attempt = (
			link: Element,
			scrollers: ReadonlyArray<{
				box: Element;
				x: number;
				y: number;
			}>,
			places: readonly Place[],
			clippers: ReturnType<typeof clippersOf>,
		) => {
			for (const [at, { box, x, y }] of scrollers.entries()) {
				const place = places[at] ?? here;
				const target = boundsOf(link);
				const { view, scaleX, scaleY } = viewOf(box);
				box.scrollBy({
					top: scrollable(box, "y")
						? (distance(
								place.down,
								[target.top, target.bottom],
								[view.top, view.bottom],
							) /
								scaleY) *
							y
						: 0,
					left: scrollable(box, "x")
						? (distance(
								place.across,
								[target.left, target.right],
								[view.left, view.right],
							) /
								scaleX) *
							x
						: 0,
					behavior: "instant",
				});
			}
			const parts = visibleParts(link, clippers);
			const reached = parts.some((shown) =>
				[
					[0.5, 0.5],
					[0.25, 0.5],
					[0.75, 0.5],
					[0.5, 0.25],
					[0.5, 0.75],
				].some(([across = 0.5, down = 0.5]) => {
					const found = document.elementFromPoint(
						shown.left + shown.width * across,
						shown.top + shown.height * down,
					);
					return found !== null && link.contains(found);
				}),
			);
			return { reached, shown: parts.length > 0 };
		};
		const problems: string[] = [];
		for (const href of wanted) {
			const link = [...root.querySelectorAll("a[href]")].find(
				(candidate) => candidate.getAttribute("href") === href,
			);
			if (link === undefined) {
				problems.push(`${href} is missing`);
				continue;
			}
			// A link with no box of its own is drawn, and visible, where
			// what it holds is.
			const boxless = getComputedStyle(link).display === "contents";
			if (
				boxless ? rectsOf(link).length === 0 : !link.checkVisibility()
			) {
				problems.push(`${href} isn't drawn`);
				continue;
			}
			const boxes: Element[] = [];
			for (
				let box = link.parentElement;
				box !== null;
				box = box.parentElement
			) {
				boxes.push(box);
			}
			// A wrapper with no box of its own (display: contents) paints
			// no opacity.
			const transparent = [link, ...boxes].some((box) => {
				const style = getComputedStyle(box);
				return (
					style.display !== "contents" && Number(style.opacity) === 0
				);
			});
			const visible = boxless
				? getComputedStyle(link).visibility === "visible" ||
					[...link.querySelectorAll("*")].some((inside) =>
						inside.checkVisibility({ visibilityProperty: true }),
					)
				: link.checkVisibility({ visibilityProperty: true });
			if (!visible || transparent) {
				problems.push(`${href} isn't visible`);
				continue;
			}
			// The boxes a visitor can scroll that move the link, innermost
			// first; one that hides what overflows stays put, as it does for
			// them.
			const holders = holdersOf(link);
			const scrollers = holders
				.filter((box) => scrollable(box, "y") || scrollable(box, "x"))
				.map((box) => ({
					box,
					x: directionOf(box, link, "x"),
					y: directionOf(box, link, "y"),
				}));
			const before = scrollers.map(({ box }) => ({
				box,
				top: box.scrollTop,
				left: box.scrollLeft,
			}));
			const clippers = clippersOf(holders);
			let reached = false;
			let shown = false;
			for (const places of triesFor(scrollers.map(({ box }) => box))) {
				const tried = attempt(link, scrollers, places, clippers);
				for (const { box, top, left } of before.toReversed()) {
					box.scrollTo({ top, left, behavior: "instant" });
				}
				shown ||= tried.shown;
				reached = tried.reached;
				if (reached) {
					break;
				}
			}
			if (reached) {
				continue;
			}
			// Out of reach. One that showed somewhere is covered there, or
			// clipped in a way these boxes don't tell, like a clip-path.
			// One that never did: a box that holds it and hides what
			// overflows one way, and that a visitor can't scroll that way,
			// keeps it out of its clipping edges that way. Each way is
			// judged on its own, since a box can hide what overflows across
			// and still show what hangs below it.
			const where = boundsOf(link);
			const hiddenBy =
				!shown &&
				holders.some((box) => {
					const isPage = box === document.scrollingElement;
					const style = getComputedStyle(box);
					const keepsOut = (axis: Axis) =>
						(isPage ||
							(!nonClipping.has(style.display) &&
								style[
									axis === "y" ? "overflowY" : "overflowX"
								] !== "visible")) &&
						!scrollable(box, axis);
					const [top, bottom] = isPage
						? [0, innerHeight]
						: clipEdgesOf(box, "y");
					const [left, right] = isPage
						? [0, innerWidth]
						: clipEdgesOf(box, "x");
					return (
						(keepsOut("y") &&
							(where.bottom <= top || where.top >= bottom)) ||
						(keepsOut("x") &&
							(where.right <= left || where.left >= right))
					);
				});
			problems.push(
				hiddenBy
					? `${href} is only in view by scrolling a box that doesn't scroll`
					: `${href} is clipped or covered`,
			);
		}
		return problems;
	}, hrefs);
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
	return withoutTransparent(page, async () => outOfOrderNow(page));
}

/** shownOutOfOrder, read from the page as it is. */
async function outOfOrderNow(page: Page) {
	return page.evaluate(
		({ source, flags }) => {
			const names = new RegExp(source, flags);
			// Everything here runs in the page, which gets this function's
			// text alone, so its helpers live inside it.
			// Transparent boxes are hidden by now (withoutTransparent), so
			// opacity needn't be read: a boxless wrapper's own opacity
			// hides nothing.
			// oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function to the page on its own
			const isShown = (element: Element) =>
				element.checkVisibility({ visibilityProperty: true });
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
				// Each match names its studio's key in a group of its own.
				const studios = new Set(
					Array.from(
						said
							.normalize("NFD")
							.replaceAll(/\p{M}/gu, "")
							.matchAll(names),
						(match) =>
							// A group that didn't match is undefined.
							Object.entries<string | undefined>(
								match.groups ?? {},
							).find(([, value]) => value !== undefined)?.[0],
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
					if (items[0]?.studio !== "bareSkinCo") {
						out.push(
							`<${group.tagName.toLowerCase()} class="${group.getAttribute("class") ?? ""}">`,
						);
					}
				}
			}
			return out;
		},
		{ source: studioPattern().source, flags: studioPattern().flags },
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

test("fully transparent text doesn't count as shown, or in the order", async ({
	page,
}) => {
	await page.setContent(
		[
			"<style>.faded { opacity: 0 }</style>",
			'<ul><li>Bare Skin Co</li><li class="faded" data-visibility-value="keep">Cherry Glow Studio</li></ul>',
			'<p><span style="opacity: 0">Bare Skin Co, </span>Cherry Glow Studio and Bare Skin Co share a suite.</p>',
			// Inside a transparent box, even a part that says visible is unseen.
			'<p class="faded">Cherry Glow Studio and <span style="visibility: visible">Cherry Glow Studio</span></p>',
		].join(""),
	);
	const before = await page.locator("body").innerHTML();
	const shown = await shownText(page.locator("body"));
	const lines = shown.split("\n").filter((line) => line.trim() !== "");
	expect(lines.map((line) => namesIn(line))).toEqual([
		["Bare Skin Co"],
		["Cherry Glow Studio", "Bare Skin Co"],
	]);
	expect(reversedSentences(shown, "en")).toHaveLength(1);
	// The page is exactly as it was, down to its attributes.
	expect(await page.locator("body").innerHTML()).toBe(before);
});

// A visibility transition doesn't keep transparent text in view.
test("transparent text with a visibility transition doesn't count", async ({
	page,
}) => {
	await page.setContent(
		'<p style="opacity: 0">Cherry Glow Studio <span style="transition: visibility 5s">and Cherry Glow Studio</span></p><p>Bare Skin Co</p>',
	);
	expect(namesIn(await shownText(page.locator("body")))).toEqual([
		"Bare Skin Co",
	]);
});

// A boxless wrapper's opacity hides nothing: browsers paint its children,
// so a reversed row of them is still caught.
test("a reversed row is caught through transparent boxless wrappers", async ({
	page,
}) => {
	await page.setContent(
		'<ul class="boxless" style="display: flex; flex-direction: row-reverse; list-style: none"><li style="display: contents; opacity: 0"><span>Bare Skin Co</span></li><li style="display: contents; opacity: 0"><span>Cherry Glow Studio</span></li></ul>',
	);
	expect(await shownOutOfOrder(page)).toEqual(['<ul class="boxless">']);
});

// An item's transparent words don't count toward the studio it names.
test("a reversed row is caught past an item's transparent words", async ({
	page,
}) => {
	await page.setContent(
		'<ul class="transparent-words" style="display: flex; list-style: none"><li>Cherry Glow Studio<span style="opacity: 0"> and Bare Skin Co</span></li><li>Bare Skin Co</li></ul>',
	);
	expect(await shownOutOfOrder(page)).toEqual([
		'<ul class="transparent-words">',
	]);
});

// A wrapper with no box of its own shows its text all the same.
test("text in a display: contents wrapper counts as shown", async ({
	page,
}) => {
	await page.setContent(
		'<p><span style="display: contents">Bare Skin Co</span> and <span style="display: contents">Cherry Glow Studio</span></p>',
	);
	expect(namesIn(await shownText(page.locator("body")))).toEqual([
		"Bare Skin Co",
		"Cherry Glow Studio",
	]);
});

// A card left clipped away still reads in order, so its rows must also be
// where a pointer finds them.
test("a clipped card's rows can't be pointed at", async ({ page }) => {
	await page.setContent(
		[
			'<div id="open"><a href="/b">Bare Skin Co</a> <a href="/c" aria-label="Book with Cherry Glow Studio">Book</a></div>',
			'<div id="clipped" style="clip-path: inset(0 0 100% 0)"><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div>',
		].join(""),
	);
	expect(await unreachableLinks(page.locator("#open"), ["/b", "/c"])).toEqual(
		[],
	);
	expect(
		await unreachableLinks(page.locator("#clipped"), ["/b", "/c"]),
	).toEqual(["/b is clipped or covered", "/c is clipped or covered"]);
});

/** A full-screen menu with both studios' rows below its fold, scrolling as overflow-y says. */
function menuScrolling(overflow: string) {
	return `<div id="${overflow}" style="position: fixed; inset: 0; overflow-y: ${overflow}; background: white"><div style="height: 3000px"></div><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div>`;
}

// Links below the fold of a menu a visitor can't scroll are out of reach,
// though a script could scroll them into view; so are transparent links,
// which still take a pointer's hits, and missing or undrawn ones, though
// the other links name both studios.
test("links a visitor can't scroll to, see or find are out of reach", async ({
	page,
}) => {
	await page.setContent(menuScrolling("hidden"));
	expect(
		await unreachableLinks(page.locator("#hidden"), ["/b", "/c"]),
	).toEqual([
		"/b is only in view by scrolling a box that doesn't scroll",
		"/c is only in view by scrolling a box that doesn't scroll",
	]);
	await page.setContent(menuScrolling("auto"));
	expect(await unreachableLinks(page.locator("#auto"), ["/b", "/c"])).toEqual(
		[],
	);
	await page.setContent(
		'<div id="menu"><a href="/b" style="opacity: 0">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a> <a href="/d" style="display: none">Cherry Glow Studio on Instagram</a> <a href="/e">Cherry Glow Studio on TikTok</a> <span style="opacity: 0"><a href="/g">Bare Skin Co on Instagram</a></span> <span style="display: contents; opacity: 0"><a href="/h">Bare Skin Co on TikTok</a></span></div>',
	);
	expect(
		await unreachableLinks(page.locator("#menu"), [
			"/b",
			"/c",
			"/d",
			"/e",
			"/f",
			"/g",
			"/h",
		]),
	).toEqual([
		"/b isn't visible",
		"/d isn't drawn",
		"/f is missing",
		"/g isn't visible",
	]);
	// A row that hides what overflows across, and a page locked as the
	// mobile menu locks it, hide what lies past their edges the same way.
	await page.setContent(
		'<div id="row" style="overflow-x: hidden; width: 300px; white-space: nowrap"><span style="display: inline-block; width: 1000px"></span><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div>',
	);
	expect(await unreachableLinks(page.locator("#row"), ["/b", "/c"])).toEqual([
		"/b is only in view by scrolling a box that doesn't scroll",
		"/c is only in view by scrolling a box that doesn't scroll",
	]);
	await page.setContent(
		'<html style="overflow: hidden"><body><div style="height: 3000px"></div><div id="locked"><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div></body></html>',
	);
	expect(
		await unreachableLinks(page.locator("#locked"), ["/b", "/c"]),
	).toEqual([
		"/b is only in view by scrolling a box that doesn't scroll",
		"/c is only in view by scrolling a box that doesn't scroll",
	]);
});

// A transparent box still takes a pointer's hits, so links under one are
// covered; and a box that hides only what overflows across doesn't hide
// a card hanging below it, so what keeps that card's links from a
// pointer is the cover over them.
test("links under a cover are covered, a transparent cover too", async ({
	page,
}) => {
	await page.setContent(
		'<div id="menu"><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div><div style="position: fixed; inset: 0; opacity: 0"></div>',
	);
	expect(await unreachableLinks(page.locator("#menu"), ["/b", "/c"])).toEqual(
		["/b is clipped or covered", "/c is clipped or covered"],
	);
	await page.setContent(
		'<div style="position: relative; overflow-x: clip; height: 40px"><div id="card" style="position: absolute; top: 100%; left: 0"><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div></div><div style="position: fixed; inset: 0; background: white"></div>',
	);
	expect(await unreachableLinks(page.locator("#card"), ["/b", "/c"])).toEqual(
		["/b is clipped or covered", "/c is clipped or covered"],
	);
});

// A menu shrunk by a transform scrolls in its own, unshrunk units, and
// nested menus can each need the link somewhere else: here the outer one's
// sticky header covers the top of the screen and the inner one's sticky
// footer the bottom of its view, so the inner menu has to put the link at
// its top, and the outer one the inner menu at the bottom.
test("links are reached in a shrunk menu, and in nested menus that each place them", async ({
	page,
}) => {
	await page.setContent(
		'<div id="scaled" style="position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; overflow-y: auto; transform: scale(0.5); transform-origin: 0 0; background: white"><div style="height: 3000px"></div><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div>',
	);
	expect(
		await unreachableLinks(page.locator("#scaled"), ["/b", "/c"]),
	).toEqual([]);
	await page.setContent(
		'<div id="outer" style="position: fixed; inset: 0; overflow-y: auto; background: white"><div style="position: sticky; top: 0; z-index: 1; height: 60vh; background: white">Menu</div><div style="height: 1000px"></div><div style="height: 80vh; overflow-y: auto"><div style="height: 2000px"></div><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a><div style="height: 2000px"></div><div style="position: sticky; bottom: 0; height: 48vh; background: white">More</div></div><div style="height: 1000px"></div></div>',
	);
	expect(
		await unreachableLinks(page.locator("#outer"), ["/b", "/c"]),
	).toEqual([]);
});

// A link a box clips to a small part is still reached where that part
// shows. One a menu scrolls into view under a transparent cover is
// covered, though the page around the menu is locked.
test("links are found where they show, and covered where a cover hides them", async ({
	page,
}) => {
	await page.setContent(
		'<div id="part"><div style="width: 45px; height: 60px; overflow: hidden"><a href="/b" style="display: block; width: 200px; height: 60px">Bare Skin Co</a></div><a href="/c">Cherry Glow Studio</a></div>',
	);
	expect(await unreachableLinks(page.locator("#part"), ["/b", "/c"])).toEqual(
		[],
	);
	await page.setContent(
		'<html style="overflow: hidden"><body><div id="menu" style="position: fixed; inset: 0; overflow-y: auto; background: white"><div style="height: 3000px"></div><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div><div style="position: fixed; inset: 0; opacity: 0"></div></body></html>',
	);
	expect(await unreachableLinks(page.locator("#menu"), ["/b", "/c"])).toEqual(
		["/b is clipped or covered", "/c is clipped or covered"],
	);
});

/** Markup inside a box that scrolls, as it holds more than it shows. */
function wrapped(inner: string) {
	return `<div style="height: 100px; overflow-y: auto"><div style="height: 200px">${inner}</div></div>`;
}

// A box that scrolls both ways can need to move a link across only,
// keeping it where it is down: here between a cover over the top of the
// menu and one over the rest. And boxes that can't move a link don't
// count: scrolling the boxes around a fixed menu leaves it where it is, so
// they don't crowd out the tries in which the nested menus each place it.
test("links are reached across alone, and past boxes that can't move them", async ({
	page,
}) => {
	await page.setContent(
		'<div id="both" style="position: fixed; top: 0; left: 0; width: 300px; height: 300px; overflow: auto; background: white"><div style="position: relative; width: 2000px; height: 3000px"><a href="/b" style="position: absolute; left: 1500px; top: 1055px; height: 10px; font-size: 8px">Bare Skin Co</a><a href="/c" style="position: absolute; left: 1600px; top: 1055px; height: 10px; font-size: 8px">Cherry Glow Studio</a></div></div><div style="position: fixed; top: 0; left: 0; width: 300px; height: 40px; background: white"></div><div style="position: fixed; top: 80px; left: 0; width: 300px; height: 220px; background: white"></div>',
	);
	// Scrolled so the links sit between the covers, where putting them at
	// the middle, the end or the start of the view moves them under one.
	await page.locator("#both").evaluate((menu) => {
		menu.scrollTop = 1000;
	});
	expect(await unreachableLinks(page.locator("#both"), ["/b", "/c"])).toEqual(
		[],
	);
	await page.setContent(
		wrapped(
			wrapped(
				wrapped(
					'<div id="outer" style="position: fixed; inset: 0; overflow-y: auto; background: white"><div style="position: sticky; top: 0; z-index: 1; height: 60vh; background: white">Menu</div><div style="height: 1000px"></div><div style="height: 80vh; overflow-y: auto"><div style="height: 2000px"></div><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a><div style="height: 2000px"></div><div style="position: sticky; bottom: 0; height: 48vh; background: white">More</div></div><div style="height: 1000px"></div></div>',
				),
			),
		),
	);
	expect(
		await unreachableLinks(page.locator("#outer"), ["/b", "/c"]),
	).toEqual([]);
});

// A menu turned over by a transform scrolls the other way on the screen,
// and a fixed link is held, and clipped, by a box with a translate, as
// with a transform. Overflow doesn't clip an inline box, and a link with
// no box of its own shows where what it holds does.
test("links are reached in a menu turned over, a strip a translate clips, an inline box, and a boxless link", async ({
	page,
}) => {
	await page.setContent(
		'<div id="turned" style="position: fixed; inset: 0; overflow-y: auto; transform: scaleY(-1); background: white"><div style="height: 3000px"></div><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div>',
	);
	expect(
		await unreachableLinks(page.locator("#turned"), ["/b", "/c"]),
	).toEqual([]);
	await page.setContent(
		'<div id="strip"><div style="translate: 0px; width: 45px; height: 60px; overflow: hidden"><a href="/b" style="position: fixed; top: 0; left: 0; display: block; width: 200px; height: 60px">Bare Skin Co</a></div><a href="/c">Cherry Glow Studio</a></div>',
	);
	expect(
		await unreachableLinks(page.locator("#strip"), ["/b", "/c"]),
	).toEqual([]);
	await page.setContent(
		'<p id="inline"><span style="overflow: hidden"><a href="/b">Bare Skin Co</a></span> <a href="/c" style="display: contents"><span>Cherry Glow Studio</span></a></p>',
	);
	expect(
		await unreachableLinks(page.locator("#inline"), ["/b", "/c"]),
	).toEqual([]);
});

// overflow: clip clips at overflow-clip-margin past the padding box, so a
// link drawn in that margin shows, where browsers draw it there: Chromium
// does, and WebKit, which has no overflow-clip-margin, clips at the
// padding box.
test("links in a box's clip margin are reached where browsers draw them", async ({
	page,
	browserName,
}) => {
	await page.setContent(
		'<div id="margin"><div style="width: 45px; height: 60px; overflow: clip; overflow-clip-margin: 60px"><a href="/b" style="display: block; margin-left: 50px; width: 40px; height: 60px">Bare Skin Co</a></div><a href="/c">Cherry Glow Studio</a></div>',
	);
	expect(
		await unreachableLinks(page.locator("#margin"), ["/b", "/c"]),
	).toEqual(
		browserName === "chromium"
			? []
			: ["/b is only in view by scrolling a box that doesn't scroll"],
	);
});

// A link that shows in a box that hides what overflows is reached by
// scrolling only the box a visitor can, the menu around it, though
// scrollIntoView, keeping its scroll-margin clear, would scroll the hidden
// box too, wherever it puts the link.
test("links are reached without scrolling a box that hides overflow", async ({
	page,
}) => {
	await page.setContent(
		'<div id="nested" style="position: fixed; inset: 0; overflow-y: auto; background: white"><div style="height: 2000px"></div><div style="height: 100px; overflow: hidden"><div style="height: 60px"></div><p style="margin: 0; line-height: 20px"><a href="/b" style="scroll-margin-bottom: 40px">Bare Skin Co</a> <a href="/c" style="scroll-margin-bottom: 40px">Cherry Glow Studio</a></p><div style="height: 200px"></div></div><div style="height: 2000px"></div></div>',
	);
	expect(
		await unreachableLinks(page.locator("#nested"), ["/b", "/c"]),
	).toEqual([]);
});

// Smooth scrolling doesn't hold a link out of view, and a sticky header
// over the middle of the screen doesn't count, as another spot is clear.
test("links are reached however their menu scrolls", async ({ page }) => {
	await page.setContent(
		'<div id="smooth" style="position: fixed; inset: 0; overflow-y: auto; scroll-behavior: smooth; background: white"><div style="height: 3000px"></div><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a></div>',
	);
	expect(
		await unreachableLinks(page.locator("#smooth"), ["/b", "/c"]),
	).toEqual([]);
	await page.setContent(
		'<div id="sticky" style="position: fixed; inset: 0; overflow-y: auto; background: white"><div style="position: sticky; top: 0; height: 60vh; background: white">Menu</div><div style="height: 2000px"></div><a href="/b">Bare Skin Co</a> <a href="/c">Cherry Glow Studio</a><div style="height: 2000px"></div></div>',
	);
	expect(
		await unreachableLinks(page.locator("#sticky"), ["/b", "/c"]),
	).toEqual([]);
	// Across too: a row's sticky control at its end covers a link brought
	// just into view, and not one brought to the middle.
	await page.setContent(
		'<div id="across" style="display: flex; overflow-x: auto; width: 300px"><div style="flex: none; width: 600px"></div><a href="/b" style="flex: none; width: 80px">Bare Skin Co</a><a href="/c" style="flex: none; width: 80px">Cherry Glow Studio</a><div style="flex: none; width: 600px"></div><div style="flex: none; width: 120px; position: sticky; right: 0; background: white">More</div></div>',
	);
	expect(
		await unreachableLinks(page.locator("#across"), ["/b", "/c"]),
	).toEqual([]);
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

// A studio's own page is hers alone, at each project's width: no line of
// its innerText (lines as the browser breaks them, where blocks and flex
// items start new ones), and nothing a screen reader announces, names the
// other studio or waxer. The build's check reads the HTML at its narrowest
// and widest, with each flex item's words apart from the next item's.
for (const sitePage of sitePages.filter(({ kind }) => kind === "studio")) {
	const others = otherStudioOn(sitePage.path);
	test.describe(sitePage.name, { tag: sitePageTag }, () => {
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

	test.describe(sitePage.name, { tag: sitePageTag }, () => {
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
				const { outline } = await read(page.locator("body"));
				const shown = await shownText(page.locator("body"));
				expect(counts).toContain(new Set(namesIn(shown)).size);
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
				const openedShows = await shownText(openedPart);
				expect(counts).toContain(new Set(namesIn(opened.outline)).size);
				expect(counts).toContain(new Set(namesIn(openedShows)).size);
				expect(namesCherryGlowFirst(openedShows)).toBe(false);
				// And a pointer finds each link it opens to show.
				if (state.trigger !== undefined) {
					expect(linksOf(state).length).toBeGreaterThan(1);
					await expect
						.poll(async () =>
							unreachableLinks(openedPart, linksOf(state)),
						)
						.toEqual([]);
				}
			});
		}
	});
}
