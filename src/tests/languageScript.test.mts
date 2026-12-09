import { expect, test } from "vitest";

import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const indexHtml = readFileSync(
	new URL("../../index.html", import.meta.url),
	"utf8",
);
const inlineScripts = Array.from(
	indexHtml.matchAll(/<script>(.*?)<\/script>/gsu),
	([, body = ""]) => body,
);
const [script = ""] = inlineScripts;

// Any origin: the script only compares the referrer with location.origin,
// so it works the same on Deploy Previews and in `pnpm preview`.
const origin = "https://site.test";

type Visit = {
	path?: string;
	search?: string;
	hash?: string;
	/** The language choice saved before, if any. */
	saved?: string;
	/** Whether this tab has already shown a page of the site. */
	seenInTab?: boolean;
	/** The address the script noted when it last switched this tab to /es. */
	switchedFrom?: string;
	browserLanguage?: string;
	/** How the page was reached: navigate, reload or back_forward. */
	navigation?: string;
	/** The page the visitor came from, if the browser says. */
	referrer?: string;
	/** Storage a privacy setting blocks. */
	blocked?: boolean;
	/** The page's canonical address, which only a real page has. */
	canonical?: string;
};

function fakeStorage(entries: Record<string, string>, blocked: boolean) {
	const map = new Map(Object.entries(entries));
	const check = () => {
		if (blocked) {
			throw new Error("SecurityError");
		}
	};
	return {
		map,
		getItem(key: string) {
			check();
			return map.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			check();
			map.set(key, value);
		},
		removeItem(key: string) {
			check();
			map.delete(key);
		},
	};
}

/** Loads a page: runs index.html's script against a fake browser, and sums up what happened. */
function visit({
	path = "/",
	search = "",
	hash = "",
	saved,
	seenInTab = false,
	switchedFrom,
	browserLanguage = "en-US",
	navigation = "navigate",
	referrer = "",
	blocked = false,
	canonical,
}: Visit) {
	const local = fakeStorage(
		saved === undefined ? {} : { "beauty-space-language": saved },
		blocked,
	);
	const session = fakeStorage(
		{
			...(seenInTab ? { "beauty-space-language-checked": "true" } : {}),
			...(switchedFrom === undefined
				? {}
				: { "beauty-space-language-switched": switchedFrom }),
		},
		blocked,
	);
	/** Every address the script sent the visitor to, in order. */
	const replaced: string[] = [];
	const documentElement = { hidden: false };
	const location = {
		pathname: path,
		// An empty query reads as "" but stays in the address as "?".
		search: search === "?" ? "" : search,
		hash,
		origin,
		href: `${origin}${path}${search}${hash}`,
		replace(url: string) {
			replaced.push(url);
		},
	};
	runInNewContext(script, {
		location,
		history: {
			state: null,
			// Changes the address without loading anything.
			replaceState(_state: unknown, _unused: string, url: string) {
				const next = new URL(url, location.href);
				location.pathname = next.pathname;
				location.search = next.search;
				location.hash = next.hash;
				location.href = next.href;
			},
		},
		localStorage: local,
		sessionStorage: session,
		navigator: { language: browserLanguage },
		performance: { getEntriesByType: () => [{ type: navigation }] },
		document: {
			documentElement,
			referrer,
			querySelector: (selector: string) =>
				selector === 'head > link[rel~="canonical" i]' &&
				canonical !== undefined
					? { href: canonical }
					: null,
		},
		URL,
	});
	return {
		/** The page's address once the script has run. */
		address: location.href.slice(origin.length),
		redirect: replaced.at(-1) ?? null,
		hidden: documentElement.hidden,
		/** The language choice saved now, if any. */
		saved: local.map.get("beauty-space-language") ?? null,
		/** The address the script noted for its switch, if any. */
		switched: session.map.get("beauty-space-language-switched") ?? null,
	};
}

test("index.html has exactly one inline script, this one", () => {
	expect(inlineScripts).toHaveLength(1);
	expect(script).toContain("beauty-space-language-checked");
});

// It reads the page's canonical link, which the build writes in place of
// <!--app-head-->. A browser runs a script as soon as it reads it, so it
// has to come after that.
test("the script comes after the page's own head tags", () => {
	expect(indexHtml.indexOf("<!--app-head-->")).toBeGreaterThan(-1);
	expect(indexHtml.indexOf("<script>")).toBeGreaterThan(
		indexHtml.indexOf("<!--app-head-->"),
	);
});

test("a Spanish browser's first visit to / switches to /es, keeping the query and hash, and hides the English page", () => {
	expect(
		visit({
			browserLanguage: "es-MX",
			search: "?ref=test",
			hash: "#content",
		}),
	).toMatchObject({ redirect: "/es?ref=test#content", hidden: true });
});

// Netlify serves the home page at these addresses too.
test.each(["//", "/index.html"])(
	"a Spanish browser's first visit to %s switches to /es as well",
	(path) => {
		expect(visit({ browserLanguage: "es-MX", path })).toMatchObject({
			redirect: "/es",
			hidden: true,
		});
	},
);

test.each<[string, Visit]>([
	[
		"a later page in the same tab",
		{ browserLanguage: "es", seenInTab: true },
	],
	["an English browser", { browserLanguage: "en-US" }],
	["a Spanish page", { browserLanguage: "es", path: "/es" }],
	["a studio's page", { browserLanguage: "es", path: "/bare-skin" }],
	[
		"a Spanish studio's page",
		{ browserLanguage: "es", path: "/es/bare-skin" },
	],
	["blocked storage", { browserLanguage: "es", blocked: true }],
	// Codex's cases: a fresh tab that wasn't reached from outside the site.
	[
		"a link from another page of the site",
		{ browserLanguage: "es", referrer: `${origin}/bare-skin` },
	],
	["a reload", { browserLanguage: "es", navigation: "reload" }],
	["Back or Forward", { browserLanguage: "es", navigation: "back_forward" }],
])("keeps the address on %s", (_case, options) => {
	expect(visit(options)).toMatchObject({ redirect: null, hidden: false });
});

test.each<[string, Visit]>([
	[
		"a typed address in a tab already in use",
		{ saved: "es", seenInTab: true },
	],
	["a search result", { saved: "es", referrer: "https://www.google.com/" }],
	[
		"a link from a look-alike address",
		{ saved: "es", referrer: `${origin}.example/` },
	],
	["an English browser", { saved: "es", browserLanguage: "en-US" }],
])("a saved Spanish choice switches / to /es after %s", (_case, options) => {
	expect(visit(options)).toMatchObject({ redirect: "/es" });
});

test.each<[string, Visit]>([
	["a reload", { saved: "es", navigation: "reload" }],
	["a link within the site", { saved: "es", referrer: `${origin}/` }],
	["a studio's page", { saved: "es", path: "/cherry-glow" }],
	["a Spanish page", { saved: "es", path: "/es" }],
	[
		"a Spanish browser that chose English",
		{ saved: "en", browserLanguage: "es" },
	],
])("a saved choice keeps the address on %s", (_case, options) => {
	expect(visit(options)).toMatchObject({ redirect: null });
});

test("a saved value that isn't a language counts as no choice", () => {
	expect(visit({ saved: "fr", browserLanguage: "es" })).toMatchObject({
		redirect: "/es",
	});
	expect(visit({ saved: "fr", browserLanguage: "en" })).toMatchObject({
		redirect: null,
	});
});

// Only the language links lead from a page of the site to a page in the
// other language, so arriving that way is a choice, however the link was
// opened: a click, a key, a new tab or the link's own menu.
test.each<[string, Visit, string]>([
	["/es from /", { path: "/es", referrer: `${origin}/` }, "es"],
	["/ from /es", { path: "/", referrer: `${origin}/es` }, "en"],
	[
		"/es/bare-skin from /bare-skin",
		{ path: "/es/bare-skin", referrer: `${origin}/bare-skin` },
		"es",
	],
	[
		"/cherry-glow from /es/cherry-glow with a query",
		{ path: "/cherry-glow", referrer: `${origin}/es/cherry-glow?ref=x` },
		"en",
	],
	[
		"/ from the Spanish not-found page",
		{ path: "/", referrer: `${origin}/es/nope` },
		"en",
	],
	[
		"/ from /es by a Spanish browser",
		{ path: "/", referrer: `${origin}/es`, browserLanguage: "es-MX" },
		"en",
	],
])("arriving at %s saves that page's language", (_case, options, language) => {
	expect(visit(options)).toMatchObject({ saved: language, redirect: null });
});

test.each<[string, Visit]>([
	[
		"a page in the same language",
		{ path: "/es/bare-skin", referrer: `${origin}/es` },
	],
	["another site", { path: "/es", referrer: "https://www.google.com/" }],
	["a look-alike address", { path: "/es", referrer: `${origin}.example/` }],
	["nowhere, as from a typed address", { path: "/es" }],
	["a reload", { path: "/es", referrer: `${origin}/`, navigation: "reload" }],
	[
		"Back or Forward",
		{ path: "/es", referrer: `${origin}/`, navigation: "back_forward" },
	],
])("arriving from %s saves nothing", (_case, options) => {
	expect(visit(options)).toMatchObject({ saved: null });
});

test("the script's own switch to /es isn't taken for a choice", () => {
	// A Spanish browser's first visit to / switches, noting where from.
	expect(visit({ browserLanguage: "es-MX", search: "?ref=x" })).toMatchObject(
		{
			redirect: "/es?ref=x",
			switched: `${origin}/?ref=x`,
		},
	);
	// /es, reached from that address, clears the note and saves nothing.
	expect(
		visit({
			path: "/es",
			search: "?ref=x",
			referrer: `${origin}/?ref=x`,
			switchedFrom: `${origin}/?ref=x`,
		}),
	).toMatchObject({ saved: null, switched: null });
});

// An empty query keeps its "?" in the address, so the note must too.
test("the switch from /? isn't taken for a choice either", () => {
	expect(
		visit({ browserLanguage: "es-MX", search: "?", hash: "#top" }),
	).toMatchObject({ redirect: "/es#top", switched: `${origin}/?` });
	expect(
		visit({
			path: "/es",
			referrer: `${origin}/?`,
			switchedFrom: `${origin}/?`,
		}),
	).toMatchObject({ saved: null, switched: null });
});

// Netlify serves the Spanish home at these spellings too, and the app reads
// them as Spanish once it starts; the script reads them the same way.
test.each<[string, Visit, string | null]>([
	["/ from /es.html", { path: "/", referrer: `${origin}/es.html` }, "en"],
	["/ from /e%73", { path: "/", referrer: `${origin}/e%73` }, "en"],
	["/ from /es.html/", { path: "/", referrer: `${origin}/es.html/` }, "en"],
	[
		"/ from /es.html/x, which isn't Spanish",
		{ path: "/", referrer: `${origin}/es.html/x` },
		null,
	],
	[
		"/es/bare-skin from /es.html",
		{ path: "/es/bare-skin", referrer: `${origin}/es.html` },
		null,
	],
	["/es.html from /", { path: "/es.html", referrer: `${origin}/` }, "es"],
])("arriving at %s saves %s", (_case, options, language) => {
	expect(visit(options)).toMatchObject({ saved: language });
});

// A note left by a switch that never arrived, say one the visitor
// stopped, mustn't hide a later choice.
test.each<[string, Visit, string]>([
	[
		"/es/bare-skin from /bare-skin",
		{
			path: "/es/bare-skin",
			referrer: `${origin}/bare-skin`,
			switchedFrom: `${origin}/`,
		},
		"es",
	],
	[
		"/bare-skin from /es/bare-skin",
		{
			path: "/bare-skin",
			referrer: `${origin}/es/bare-skin`,
			switchedFrom: `${origin}/`,
		},
		"en",
	],
])("an old switch note doesn't stop %s saving", (_case, options, language) => {
	expect(visit(options)).toMatchObject({ saved: language, switched: null });
});

test("blocked storage doesn't break the page", () => {
	expect(() =>
		visit({ path: "/es", referrer: `${origin}/`, blocked: true }),
	).not.toThrow();
});

// Netlify serves a page at spellings of its address that read as the
// other language, like /es%2Fbare-skin for the Spanish /es/bare-skin. The
// next page judges this one's language by its address, so the page takes
// its own address, from its canonical link, before anyone can follow a
// link from it.
// A canonical link names the live site, whatever origin the page is on.
const canonicalSite = "https://canonical.test";

test("a Spanish page at an address that reads as English takes its own address, query and hash kept", () => {
	expect(
		visit({
			path: "/es%2Fbare-skin",
			search: "?ref=x",
			hash: "#book",
			canonical: `${canonicalSite}/es/bare-skin`,
		}),
	).toMatchObject({
		address: "/es/bare-skin?ref=x#book",
		redirect: null,
		saved: null,
	});
	// Following English from there is then a choice of English, and the
	// Spanish home link isn't a choice at all.
	expect(
		visit({ path: "/bare-skin", referrer: `${origin}/es/bare-skin` }),
	).toMatchObject({ saved: "en" });
	expect(
		visit({ path: "/es", referrer: `${origin}/es/bare-skin`, saved: "en" }),
	).toMatchObject({ saved: "en" });
});

test.each<[string, Visit]>([
	[
		"a page at its own address",
		{ path: "/bare-skin", canonical: `${canonicalSite}/bare-skin` },
	],
	[
		"/index.html, which reads as English too",
		{ path: "/index.html", canonical: `${canonicalSite}/` },
	],
	[
		"/es.html/, which reads as Spanish too",
		{ path: "/es.html/", canonical: `${canonicalSite}/es` },
	],
	// The rules keep %2F as it is, so Netlify sends the English not-found
	// page here, which has no canonical link.
	["the English not-found page at /es%2Fnope", { path: "/es%2Fnope" }],
])("%s keeps its address", (_case, options) => {
	expect(visit(options).address).toBe(options.path);
});
