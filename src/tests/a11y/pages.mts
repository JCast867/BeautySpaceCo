import type { BrowserContext, Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { siteOrigin } from "../../config/site.ts";
import { namesOtherThan } from "../../prerender/names.ts";

type PageState = {
	name: string;
	/** The control that opens this state; none for the page at rest. */
	trigger?: (page: Page) => Locator;
	/**
	 * How the open state shows: a button's aria-expanded, or, for a Book
	 * card, the open attribute of the <details> around its <summary>.
	 */
	opens?: "aria-expanded" | "details";
	/**
	 * The media query where its control shows, the same breakpoint as the
	 * Tailwind class that hides it elsewhere. Without one, the control
	 * shows at every size.
	 */
	shownWhen?: string;
	/** Why that control is missing at the other screen sizes. */
	missingBecause?: string;
};

/** A state with a control that opens it. */
type OpenedState = PageState & { trigger: (page: Page) => Locator };

const atRest: PageState = { name: "at rest" };
const mobileMenu: OpenedState = {
	name: "with the mobile menu open",
	trigger: (page) => page.locator('[aria-controls="mobile-menu"]'),
	// md:hidden
	shownWhen: "(width < 48rem)",
	missingBecause: "The menu button only shows below 768px.",
};
const headerSocialCard: OpenedState = {
	name: "with a header social card open",
	trigger: (page) =>
		page
			.getByRole("banner")
			.getByRole("button", { name: "Instagram", exact: false }),
	// max-xl:hidden
	shownWhen: "(width >= 80rem)",
	missingBecause: "The header's social icons only show from 1280px wide.",
};
const footerSocialCard: OpenedState = {
	name: "with a footer social card open",
	trigger: (page) =>
		page
			.getByRole("contentinfo")
			.getByRole("button", { name: "Instagram", exact: false }),
};

/** The states whose control shows only at some screen sizes, or that a spec opens itself. */
export const pageStates = { mobileMenu, headerSocialCard, footerSocialCard };
const headerBookCard: PageState = {
	name: "with the header's Book card open",
	trigger: (page) => page.getByRole("banner").locator("summary"),
	opens: "details",
};
const pageBookCard: PageState = {
	name: "with the page's Book card open",
	trigger: (page) => page.getByRole("main").locator("summary"),
	opens: "details",
};

type SitePage = {
	/** Names the page in test titles. */
	name: string;
	/** Starts the file name of its saved screen reader outline. */
	outline: string;
	path: string;
	/** A home page, a waxer's own page, or a not-found page. */
	kind: "home" | "studio" | "not-found";
	/** The HTTP status Netlify answers with. */
	status: 200 | 404;
	language: "en" | "es";
	/** What the browser tab says, the first thing a screen reader announces. */
	title: string;
	/** What search results show beneath the title. */
	description: string;
	/** Its address on the live site; not-found pages have none. */
	canonical: string | null;
	/**
	 * The page at rest, then with each of its menus and cards open. The
	 * header's and footer's social cards are the same on every page that
	 * has them, so the home pages cover them. A waxer's page has none: its
	 * icons link straight to her own profiles.
	 */
	states: readonly PageState[];
};

const homeStates = [
	atRest,
	mobileMenu,
	headerSocialCard,
	footerSocialCard,
	headerBookCard,
	pageBookCard,
];
const studioStates = [atRest, mobileMenu];
const notFoundStates = [atRest, headerBookCard, pageBookCard];

/** Every page the site publishes, in each language. */
export const sitePages: readonly SitePage[] = [
	{
		name: "English home page",
		outline: "english",
		path: "/",
		kind: "home",
		status: 200,
		language: "en",
		title: "Beauty Space Co | Waxing & Brows in East Dundee, IL",
		description:
			"Bare Skin Co and Cherry Glow Studio share one space in East Dundee, IL: two licensed estheticians offering waxing and brows by appointment. Se habla español.",
		canonical: `${siteOrigin}/`,
		states: homeStates,
	},
	{
		name: "Spanish home page",
		outline: "spanish",
		path: "/es",
		kind: "home",
		status: 200,
		language: "es",
		title: "Beauty Space Co | Depilación y cejas en East Dundee, IL",
		description:
			"Bare Skin Co y Cherry Glow Studio comparten un espacio en East Dundee, IL: dos esteticistas con licencia ofrecen depilación con cera y cejas con cita previa.",
		canonical: `${siteOrigin}/es`,
		states: homeStates,
	},
	// Each waxer's own page.
	{
		name: "English Bare Skin Co page",
		outline: "english-bare-skin",
		path: "/bare-skin",
		kind: "studio",
		status: 200,
		language: "en",
		title: "Bare Skin Co",
		description:
			"Bare Skin Co offers waxing by appointment with Giselle, a licensed esthetician in East Dundee, Illinois.",
		canonical: `${siteOrigin}/bare-skin`,
		states: studioStates,
	},
	{
		name: "Spanish Bare Skin Co page",
		outline: "spanish-bare-skin",
		path: "/es/bare-skin",
		kind: "studio",
		status: 200,
		language: "es",
		title: "Bare Skin Co",
		description:
			"Bare Skin Co ofrece depilación con cera en East Dundee, Illinois. Giselle, esteticista con licencia, atiende con cita previa.",
		canonical: `${siteOrigin}/es/bare-skin`,
		states: studioStates,
	},
	{
		name: "English Cherry Glow Studio page",
		outline: "english-cherry-glow",
		path: "/cherry-glow",
		kind: "studio",
		status: 200,
		language: "en",
		title: "Cherry Glow Studio",
		description:
			"Cherry Glow Studio offers waxing by appointment with Estefania, a licensed esthetician in East Dundee, Illinois.",
		canonical: `${siteOrigin}/cherry-glow`,
		states: studioStates,
	},
	{
		name: "Spanish Cherry Glow Studio page",
		outline: "spanish-cherry-glow",
		path: "/es/cherry-glow",
		kind: "studio",
		status: 200,
		language: "es",
		title: "Cherry Glow Studio",
		description:
			"Cherry Glow Studio ofrece depilación con cera en East Dundee, Illinois. Estefania, esteticista con licencia, atiende con cita previa.",
		canonical: `${siteOrigin}/es/cherry-glow`,
		states: studioStates,
	},
	// Any address without a page of its own, like an old link or a typo.
	{
		name: "English not-found page",
		outline: "english-not-found",
		path: "/this-page-does-not-exist",
		kind: "not-found",
		status: 404,
		language: "en",
		title: "Page not found | Beauty Space Co",
		description:
			"This page doesn't exist. The link may be out of date or mistyped.",
		canonical: null,
		states: notFoundStates,
	},
	{
		name: "Spanish not-found page",
		outline: "spanish-not-found",
		path: "/es/esta-pagina-no-existe",
		kind: "not-found",
		status: 404,
		language: "es",
		title: "Página no encontrada | Beauty Space Co",
		description:
			"Esta página no existe. Puede que el enlace esté desactualizado o mal escrito.",
		canonical: null,
		states: notFoundStates,
	},
];

/**
 * The search engines a page tells to leave it out, read as the build reads
 * them (src/prerender/html.ts): a robots meta tag of theirs, its name in any
 * case, whose rules include noindex or none.
 */
export async function crawlersSkipping(page: Page) {
	return page.locator("meta[name]").evaluateAll((metas) =>
		metas.flatMap((meta) => {
			const crawler = (meta.getAttribute("name") ?? "").toLowerCase();
			const rules = (meta.getAttribute("content") ?? "")
				.toLowerCase()
				.split(/[\s,]+/u);
			return [
				"bingbot",
				"googlebot",
				"googlebot-news",
				"robots",
			].includes(crawler) &&
				(rules.includes("noindex") || rules.includes("none"))
				? [crawler]
				: [];
		}),
	);
}

/** A page's canonical links, matched as the build and the language script match them: canonical among the link's rel words, in any case. */
export const canonicalLinks = 'link[rel~="canonical" i]';

/**
 * Names a waxer's page must never mention: the other studio, by its full
 * or short name, and the other waxer, from the list the build's check
 * reads (src/prerender/names.ts). Her page is known by its address here:
 * the waxers' config, which knows the addresses, imports images, which
 * Playwright can't load.
 */
export function otherStudioOn(path: string): readonly string[] {
	if (path.endsWith("/bare-skin")) {
		return namesOtherThan("bareSkinCo");
	}
	if (path.endsWith("/cherry-glow")) {
		return namesOtherThan("cherryGlowStudio");
	}
	return [];
}

/** Requests for the site's web fonts, which come from Google Fonts. */
export const googleFonts = /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//u;

type CachedResponse = {
	status: number;
	headers: Record<string, string>;
	body: Buffer;
};

/** Font responses already downloaded by this test worker, by URL. */
const fontCache = new Map<string, CachedResponse>();

/**
 * Every test opens a fresh browser, so without this each one downloads
 * the fonts again. Hundreds of downloads in a row occasionally stall for
 * minutes, failing whichever test was waiting. This downloads each font
 * once per test worker and serves it from memory after that.
 */
async function serveFontsFromCache(target: Page | BrowserContext) {
	await target.route(googleFonts, async (route) => {
		const url = route.request().url();
		let cached = fontCache.get(url);
		if (cached === undefined) {
			const response = await route.fetch();
			// The body comes back already decompressed, so drop the headers
			// that describe the compressed original.
			const headers = Object.fromEntries(
				Object.entries(response.headers()).filter(
					([name]) =>
						!["content-encoding", "content-length"].includes(name),
				),
			);
			cached = {
				status: response.status(),
				headers,
				body: await response.body(),
			};
			if (response.ok()) {
				fontCache.set(url, cached);
			}
		}
		await route.fulfill(cached);
	});
}

/**
 * For a spec whose tests open pages without openPage, or in new tabs:
 * every page of each test's browser gets the fonts from the cache. A test
 * that doesn't wait for the fonts can end while one still downloads, and
 * the browser closing under that download would fail the test, so any
 * download still running then is dropped.
 */
export function serveFontsFromCacheInEachTest() {
	test.beforeEach(async ({ context }) => {
		await serveFontsFromCache(context);
	});
	test.afterEach(async ({ context }) => {
		await Promise.all([
			context.unrouteAll({ behavior: "ignoreErrors" }),
			...context
				.pages()
				.map((page) => page.unrouteAll({ behavior: "ignoreErrors" })),
		]);
	});
}

/**
 * Waits until React has taken over the page the build wrote, so it
 * answers clicks and keys, and checks that it took it over cleanly: not
 * failed, and not drawn again from scratch.
 */
export async function waitForApp(page: Page) {
	await page.locator("html[data-ready]").waitFor({ state: "attached" });
	expect(
		await page.locator("html").getAttribute("data-hydration"),
		"React drew the page again instead of taking over the one the server sent",
	).toBeNull();
}

/**
 * The key that moves focus to the next link or button. Safari's Tab only
 * visits form fields unless "Press Tab to highlight each item" is turned
 * on, so its keyboard users press Option+Tab instead, and WebKit here
 * behaves the same way.
 */
export function nextKey(browserName: string) {
	return browserName === "webkit" ? "Alt+Tab" : "Tab";
}

/**
 * Opens a page and waits until it has fully rendered. The web fonts are
 * awaited too: they finish after the page's load event, and until they
 * do, a wider fallback font changes the layout.
 *
 * Every page arrives as finished HTML, then React takes it over. To prove
 * that React kept that HTML rather than drawing the page again, a script
 * notes the first heading the browser reads from the page's HTML, and the
 * page must still show that same element afterwards.
 */
export async function openPage(page: Page, path: string) {
	await serveFontsFromCache(page);
	const errors: string[] = [];
	page.on("pageerror", (error) => {
		errors.push(error.message);
	});
	await page.addInitScript(() => {
		new MutationObserver((_records, observer) => {
			const heading = document.querySelector("h1");
			if (heading !== null) {
				Reflect.set(window, "serverHeading", heading);
				observer.disconnect();
			}
		}).observe(document, { childList: true, subtree: true });
	});
	await page.goto(path);
	await waitForApp(page);
	expect(
		await page.evaluate(
			() =>
				document.querySelector("#root h1") ===
				Reflect.get(window, "serverHeading"),
		),
	).toBe(true);
	expect(errors).toEqual([]);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
}

/** The states to test a page in: at rest, then with each of its menus and cards open. */
export function statesFor({ states }: SitePage) {
	return states;
}

/**
 * Controls that show together, like the header's Instagram and TikTok
 * buttons. At this screen size each must be visible, or, where their
 * breakpoint hides them, each must be hidden, and then the test skips. So
 * a control that goes missing, or shows where it shouldn't, fails rather
 * than skipping.
 */
export async function expectTriggers(
	page: Page,
	state: PageState,
	triggers: readonly Locator[],
) {
	const shown =
		state.shownWhen === undefined ||
		(await page.evaluate(
			(query) => matchMedia(query).matches,
			state.shownWhen,
		));
	await Promise.all(
		triggers.map(async (trigger) =>
			shown
				? expect(trigger).toBeVisible()
				: expect(trigger).toBeHidden(),
		),
	);
	test.skip(!shown, state.missingBecause);
}

/** A state's control, which has to show at this screen size; see expectTriggers. */
export async function expectTrigger(page: Page, state: OpenedState) {
	const trigger = state.trigger(page);
	await expectTriggers(page, state, [trigger]);
	return trigger;
}

/**
 * Puts the page into a state, skipping the test when this screen size
 * doesn't show the control for it. Opens it from the keyboard, which works
 * in every browser: Playwright's WebKit misplaces mouse clicks on macOS 26,
 * so a click would miss.
 */
export async function enterState(page: Page, state: PageState) {
	if (state.trigger === undefined) {
		return;
	}
	const trigger = await expectTrigger(page, {
		...state,
		trigger: state.trigger,
	});
	await trigger.focus();
	await page.keyboard.press("Enter");
	// A <summary> has no aria-expanded: the <details> around it opens.
	const shown =
		state.opens === "details" ? trigger.locator("xpath=..") : trigger;
	const [attribute, value] =
		state.opens === "details"
			? (["open", ""] as const)
			: (["aria-expanded", "true"] as const);
	await expect(shown).toHaveAttribute(attribute, value);
}
