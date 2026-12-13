import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { waxerAt, waxerKeys, waxerPath } from "../config/waxers.ts";
import { pathIn } from "../locales/alternates.ts";
import { useLanguage } from "../locales/language.ts";
import { fragmentIds } from "../routes/fragment.ts";
import { htmlPageAt, startAddress } from "../routes/htmlPages.ts";

test.each([
	["es", "/", "/es"],
	["en", "/es", "/"],
	["en", "/es/", "/"],
	["en", "/ES", "/"],
	["en", "/ES/Bare-Skin/", "/bare-skin"],
	["es", "/cherry-glow", "/es/cherry-glow"],
	["es", "/missing", "/es"],
	["en", "/es/x", "/"],
	["en", "/cherry-glow/extra", "/"],
] as const)("in %s, %s is %s", (language, path, expected) => {
	expect(pathIn(language, path)).toBe(expected);
});

function LanguageProbe() {
	return createElement("span", null, useLanguage());
}

/** The language the header and footer use at an address. */
function languageAt(path: string) {
	return renderToStaticMarkup(
		createElement(
			MemoryRouter,
			{ initialEntries: [path] },
			createElement(LanguageProbe),
		),
	).replaceAll(/<[^>]*>/gu, "");
}

/** Whose page the router draws at an address, if it's a waxer's. */
function waxerDrawnAt(path: string) {
	const drawn = htmlPageAt(path).path;
	return waxerKeys.find((key) =>
		(["en", "es"] as const).some(
			(language) => waxerPath(key, language) === drawn,
		),
	);
}

// The header, footer and language links work out the page from its
// address themselves. If they ever disagreed with the router, a page could
// hydrate with the wrong language or the other studio's links.
test.each([
	"/",
	"/es",
	"/ES/Bare-Skin/",
	"/es//bare-skin",
	"//bare-skin",
	"/%65s/bare-skin",
	"/bare%2Dskin",
	"/Cherry-Glow",
	"/es/cherry-glow/",
	"/cherry-glow/extra",
	"/essential",
	"/nope",
	// The Kelvin sign (K), which lowercases to k but which the router's
	// case-insensitive match doesn't treat as one.
	"/bare-s%E2%84%AAin",
	"/es/bare-s%E2%84%AAin",
])("the page's own code and the router agree about %s", (path) => {
	expect(languageAt(path)).toBe(htmlPageAt(path).language);
	expect(waxerAt(path)).toBe(waxerDrawnAt(path));
});

// Netlify also serves a page at other spellings of its address. The app
// starts where the router draws the page the server sent, so React takes
// over that page instead of drawing another.
test.each([
	["/es//bare-skin", "/es/bare-skin", "/es/bare-skin"],
	["//bare-skin", "/bare-skin", "/bare-skin"],
	["//es", "/es", "/es"],
	["//", "/", "/"],
	["/bare-skin.html", "/bare-skin", "/bare-skin"],
	["/BARE-SKIN.HTML", "/bare-skin", "/bare-skin"],
	["/bare-skin%2Ehtml", "/bare-skin", "/bare-skin"],
	["/index.html", "/", "/"],
	// Where the router already draws it, the address stays.
	["/Bare-Skin", "/bare-skin", "/Bare-Skin"],
	["/es/", "/es", "/es/"],
	// A not-found page keeps its address, with the slashes folded so the
	// router reads its language as Netlify did.
	["//es/nope", "/es/404", "/es/nope"],
	["/nope", "/404", "/nope"],
	// Netlify decodes %73 even where the router decodes nothing, because
	// of the bad escape %E9 after it.
	["/e%73/%E9", "/es/404", "/es/%E9"],
	// Decoding %65 here would make %2e%2e, which a browser reads as "..",
	// so this address keeps its escapes.
	["/es/%2%65%2%65/bare-skin", "/es/404", "/es/%2%65%2%65/bare-skin"],
	// The part that can't be decoded safely keeps its escapes; the rest,
	// like e%73, is still read, so the page stays Spanish.
	["/e%73/%2%65%2%65/bare-skin", "/es/404", "/es/%2%65%2%65/bare-skin"],
	// The router's catch-all can't match across a line break, so an address
	// with an escaped one matches no route at all, and the router would
	// draw its own error page. It starts at its not-found page's address.
	["/es/unknown%0Ademo", "/es/404", "/es/404"],
	["/foo%0D", "/404", "/404"],
	["/es/a%E2%80%A8b", "/es/404", "/es/404"],
] as const)(
	"%s, sent as %s, starts at %s, where the router draws it",
	(pathname, served, expected) => {
		const start = startAddress(pathname, served);
		expect(start).toBe(expected);
		expect(htmlPageAt(start).path).toBe(served);
	},
);

// A not-found page where the router draws a real page is left to the
// router, which draws its page from scratch. With nothing written yet, as
// in development, the address is only read as Netlify reads it.
test.each([
	["/bare%2Dskin", "/404", "/bare-skin"],
	["/es//cherry-glow", undefined, "/es/cherry-glow"],
] as const)("%s, sent as %s, starts at %s", (pathname, served, expected) => {
	expect(startAddress(pathname, served)).toBe(expected);
});

// A section's address, like /#services, as a router link or a page drawn
// from scratch looks it up: the id as written, then decoded, as Chromium
// and WebKit find it (each row checked in both), so an escaped letter
// still finds its section. An escape that isn't one stays as written, and
// bytes that aren't UTF-8 read as U+FFFD.
test.each([
	["", []],
	["#", []],
	["#services", ["services"]],
	["#%73ervices", ["%73ervices", "services"]],
	["#caf%C3%A9", ["caf%C3%A9", "café"]],
	["#%E9", ["%E9", "�"]],
	["#%61%ZZ", ["%61%ZZ", "a%ZZ"]],
	["#a%2", ["a%2"]],
	["#%C3%28", ["%C3%28", "�("]],
	["#%ED%A0%80", ["%ED%A0%80", "���"]],
	["#%EF%BB%BFx", ["%EF%BB%BFx", "﻿x"]],
	["#%2541", ["%2541", "%41"]],
] as const)("the fragment %s names %j", (hash, ids) => {
	expect(fragmentIds(hash)).toEqual(ids);
});
