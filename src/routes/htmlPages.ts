import { matchRoutes } from "react-router";

import { waxerKeys, waxerPath, waxers } from "../config/waxers.ts";
import type { Language } from "../locales/language.ts";
import { homePaths, languages } from "../locales/language.ts";
import { decodeUnreserved } from "./netlifyPath.ts";
import { routes } from "./routes.ts";

export type HtmlPage = {
	/** The address it's drawn for, like /es/bare-skin. */
	path: string;
	language: Language;
	/** 404 for the not-found pages, which Netlify serves for unknown addresses. */
	status: 200 | 404;
};

/** Each language's not-found page. Netlify sends it for any address without a page. */
export const notFoundPaths = {
	en: "/404",
	es: "/es/404",
} satisfies Record<Language, string>;

/** A language's pages: its home page, each waxer's page, then its not-found page. */
function pagesIn(language: Language): HtmlPage[] {
	const home: HtmlPage = { path: homePaths[language], language, status: 200 };
	const notFound: HtmlPage = {
		path: notFoundPaths[language],
		language,
		status: 404,
	};
	const studios = waxerKeys.map((key): HtmlPage => ({
		path: waxerPath(key, language),
		language,
		status: 200,
	}));
	return [home].concat(studios, notFound);
}

/**
 * Every page the build writes as HTML, English first. Netlify serves / as
 * index.html itself; netlify.toml has a 200 rule for each other real page
 * and a forced 404 rule for each not-found page, and
 * src/tests/notFound.test.mts checks that they agree.
 */
export const htmlPages: readonly HtmlPage[] = languages.flatMap(pagesIn);

/** The file a page is written to in dist/: / is index.html, /es/bare-skin is es/bare-skin.html. */
export function htmlFileFor(path: string) {
	return path === "/" ? "index.html" : `${path.slice(1)}.html`;
}

/**
 * The page the app draws at an address, worked out with the router's own
 * matching: it ignores letter case (A to Z), trailing slashes and escapes
 * like %2D, but a doubled slash anywhere else, as in /es//bare-skin,
 * leaves no page. Any address without a page draws its language's
 * not-found page, which is the same at every address.
 */
export function htmlPageAt(pathname: string): HtmlPage {
	const matches = matchRoutes(routes, pathname) ?? [];
	const language: Language =
		matches[0]?.route.path === homePaths.es ? "es" : "en";
	const route = matches.at(-1)?.route;
	const waxer = waxerKeys.find((key) => waxers[key].slug === route?.path);
	let path = notFoundPaths[language];
	if (route?.index === true) {
		path = homePaths[language];
	} else if (waxer !== undefined) {
		path = waxerPath(waxer, language);
	}
	const page = htmlPages.find((candidate) => candidate.path === path);
	if (page === undefined) {
		throw new Error(`No HTML page is written for ${path}.`);
	}
	return page;
}

/**
 * The address the app starts at, given the one the browser asked for and
 * the page the server sent for it (#root's data-page). Netlify reads an
 * address more loosely than the router: it folds repeated slashes, it
 * decodes escapes like %73 even where the router decodes nothing (a bad
 * escape like %E9 elsewhere in the address stops the router decoding),
 * and it finds a page's file at other spellings, like /BARE-SKIN.HTML. So
 * the address is read as Netlify reads it, and when the server sent a page
 * the router draws differently there, or where the router draws nothing,
 * the app starts at that page's own address, where React can take over
 * the page the server sent.
 */
export function startAddress(pathname: string, servedPage: string | undefined) {
	// Read part by part. Decoding a part can make a new escape, like %2e
	// from %2%65, which the browser then reads as a step up a folder; that
	// part keeps its escapes, and the rest are still read like Netlify.
	const address = pathname
		.replaceAll(/\/{2,}/gu, "/")
		.split("/")
		.map((part) => {
			const read = decodeUnreserved(part);
			return new URL(`/${read}`, "https://site.invalid").pathname ===
				`/${read}`
				? read
				: part;
		})
		.join("/");
	const served = htmlPages.find(({ path }) => path === servedPage);
	if (served === undefined) {
		return address;
	}
	if (served.status === 200 && htmlPageAt(address).path !== served.path) {
		return served.path;
	}
	// The router's catch-all can't match across a line break, so an address
	// with an escaped one, like /es/x%0Ay, matches no route at all, and the
	// router would draw its own error page over the not-found page the
	// server sent. That page's own address draws it.
	return matchRoutes(routes, address) === null ? served.path : address;
}
