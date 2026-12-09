import { useLocation } from "react-router";

import { waxerAt, waxerPath } from "../config/waxers.ts";
import type { Language } from "./language.ts";
import { homePaths, useLanguage } from "./language.ts";

/** The language a language link offers: the one this page isn't in. */
export const otherLanguage = {
	en: "es",
	es: "en",
} as const satisfies Record<Language, Language>;

/**
 * This page in a language. A studio's page leads to the same studio's page;
 * any other address, a not-found page included, leads to that language's
 * home. It ignores case and a trailing slash like the router, and never
 * reads the address's query or hash, so a page drawn ahead of time links
 * the same way as the page drawn in the browser.
 */
export function pathIn(language: Language, pathname: string) {
	const waxer = waxerAt(pathname);
	return waxer === undefined
		? homePaths[language]
		: waxerPath(waxer, language);
}

/** The other language, and where this page is in it. */
export function useAlternate() {
	const language = otherLanguage[useLanguage()];
	return { language, path: pathIn(language, useLocation().pathname) };
}
