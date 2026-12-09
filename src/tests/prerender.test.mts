import { createElement, StrictMode } from "react";
import { prerender } from "react-dom/static";
import { createMemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { readFileSync } from "node:fs";

import { App } from "../App.tsx";
import { siteOrigin, siteUrl } from "../config/site.ts";
import { prerenderPages, renderPage } from "../entryServer.tsx";
import {
	checkHtmlPage,
	fillTemplate,
	linkedPaths,
	splitRender,
} from "../prerender/html.ts";
import type { HtmlPage } from "../routes/htmlPages.ts";
import { htmlPageAt, htmlPages } from "../routes/htmlPages.ts";
import { routes } from "../routes/routes.ts";

// The source index.html stands in for the built one: it has the same
// markers and one module script.
const template = readFileSync(
	new URL("../../index.html", import.meta.url),
	"utf8",
);

function pageAt(path: string): HtmlPage {
	const page = htmlPages.find((candidate) => candidate.path === path);
	if (page === undefined) {
		throw new Error(`The build writes no page for ${path}.`);
	}
	return page;
}

/**
 * What the browser draws at an address: the app with a router in memory,
 * wrapped like the build's render so the two can be compared whole.
 */
async function renderLikeTheBrowser(url: string) {
	const { prelude } = await prerender(
		createElement(
			"html",
			{ lang: htmlPageAt(url).language },
			createElement(
				"body",
				null,
				createElement(
					"div",
					{ id: "root" },
					createElement(
						StrictMode,
						null,
						createElement(App, {
							router: createMemoryRouter(routes, {
								initialEntries: [url],
							}),
						}),
					),
				),
			),
		),
	);
	return splitRender(await new Response(prelude).text());
}

test("the build writes the eight pages, and each passes its checks", async () => {
	const pages = await prerenderPages(template);
	expect(pages.map(({ file }) => file)).toEqual([
		"index.html",
		"bare-skin.html",
		"cherry-glow.html",
		"404.html",
		"es.html",
		"es/bare-skin.html",
		"es/cherry-glow.html",
		"es/404.html",
	]);
});

test.each([
	{
		path: "/",
		lang: "en",
		title: "Beauty Space Co | Waxing &amp; Brows in East Dundee, IL",
	},
	{
		path: "/es",
		lang: "es",
		title: "Beauty Space Co | Depilación y cejas en East Dundee, IL",
	},
	{ path: "/bare-skin", lang: "en", title: "Bare Skin Co" },
	{ path: "/es/cherry-glow", lang: "es", title: "Cherry Glow Studio" },
])(
	"$path is written in its language, with its title and canonical address",
	async ({ path, lang, title }) => {
		const page = pageAt(path);
		const html = fillTemplate(template, page, await renderPage(page));
		expect(html).toContain(`<html lang="${lang}">`);
		expect(html).toContain(`<title>${title}</title>`);
		expect(html).toContain(
			`<link rel="canonical" href="${siteUrl(path)}"/>`,
		);
		expect(html).toContain(`<div id="root" data-page="${path}">`);
	},
);

test.each(["/404", "/es/404"])(
	"%s is kept out of search results and has no canonical address",
	async (path) => {
		const page = pageAt(path);
		const html = fillTemplate(template, page, await renderPage(page));
		expect(html).toContain('<meta name="robots" content="noindex"/>');
		// No canonical link, though the language script looks for one.
		expect(html).not.toMatch(/<link[^>]*rel="canonical"/u);
	},
);

// The browser has to draw exactly what the build wrote, or React keeps the
// wrong markup: production builds don't check attributes, like the menus'
// generated ids. At each address, the router's drawing in the browser
// matches the page the build wrote for it. Unknown addresses compare with
// their language's not-found page, which is the same everywhere. Which
// page the server sends, and main.tsx's start, are tested in a browser by
// src/tests/a11y/addresses.spec.mts.
test.each([
	"/",
	"/es",
	"/es/",
	"/ES",
	"/bare-skin",
	"/Bare-Skin/",
	"/es/cherry-glow",
	"/nope/deep",
	"/es/nope",
	"/ES/nope",
	"/cherry-glow/extra",
	"/index.html",
	"/es.html",
	"/bare-s%E2%84%AAin",
])("the browser draws %s exactly as the build wrote it", async (url) => {
	expect(await renderLikeTheBrowser(url)).toEqual(
		await renderPage(htmlPageAt(url)),
	);
});

test.each([
	["/", "/"],
	["//", "/"],
	["/es", "/es"],
	["/ES", "/es"],
	["/Es/", "/es"],
	["/es//", "/es"],
	["/ES/Cherry-Glow//", "/es/cherry-glow"],
	["/bare%2Dskin", "/bare-skin"],
	["/nope", "/404"],
	["/ES/nope", "/es/404"],
	["/cherry-glow/extra", "/404"],
	["/index.html", "/404"],
	["/es.html", "/404"],
	["/bare-s%E2%84%AAin", "/404"],
	["/es/bare-s%E2%84%AAin", "/es/404"],
])("the router draws %s as %s", (url, path) => {
	expect(htmlPageAt(url).path).toBe(path);
});

test("the page check catches what would break a page", async () => {
	const page = pageAt("/bare-skin");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(checkHtmlPage(html, page)).toEqual([]);
	expect(
		checkHtmlPage(
			html.replace("</title>", "</title><title>Again</title>"),
			page,
		),
	).toContain("has 2 titles in its head, not 1 with text");
	expect(
		checkHtmlPage(html.replace(/<link rel="canonical"[^>]*>/u, ""), page),
	).toContain(
		`needs one canonical link to ${siteUrl("/bare-skin")}, in its head, without hreflang, lang, media or type`,
	);
	expect(
		checkHtmlPage(
			html.replace('<html lang="en">', '<html lang="es">'),
			page,
		),
	).toContain('needs <html lang="en">');
	expect(
		checkHtmlPage(
			html.replace("</body>", "Cherry Glow Studio</body>"),
			page,
		),
	).toContain("names Cherry Glow Studio, from the other studio");
	expect(
		checkHtmlPage(
			html.replace(
				"</title>",
				"</title><title data-default>Again</title>",
			),
			page,
		),
	).toContain("has 2 titles in its head, not 1 with text");
	// An <svg>'s own title names the drawing, not the page.
	expect(
		checkHtmlPage(
			html.replace("</h1>", "</h1><svg><title>Logo</title></svg>"),
			page,
		),
	).toEqual([]);
	expect(
		checkHtmlPage(html.replace(' src="/src/main.tsx"', ""), page),
	).toContain("has a module script with no src, so React never starts");
	expect(
		checkHtmlPage(
			html.replace('src="/src/main.tsx"', 'src="https://"'),
			page,
		),
	).toContain(
		"has a module script from somewhere else, so React never starts",
	);
	// Nor is a script inside a template inside a template, or a <noscript>,
	// or one that isn't a script file.
	const moduleTag = /<script type="module"[^>]*><\/script>/u;
	expect(
		checkHtmlPage(
			html.replace(
				moduleTag,
				(tag) => `<template><template></template>${tag}</template>`,
			),
			page,
		),
	).toContain("has 0 module scripts, not 1");
	expect(
		checkHtmlPage(
			html.replace(moduleTag, (tag) => `<noscript>${tag}</noscript>`),
			page,
		),
	).toContain("has 0 module scripts, not 1");
	expect(
		checkHtmlPage(
			html.replace('src="/src/main.tsx"', 'src="/index.html"'),
			page,
		),
	).toContain(
		"has a module script that isn't a script file, so React never starts",
	);
	// A template's content isn't part of the page until a script uses it.
	expect(
		checkHtmlPage(
			html.replace(
				/<script type="module"[^>]*><\/script>/u,
				(tag) => `<template>${tag}</template>`,
			),
			page,
		),
	).toContain("has 0 module scripts, not 1");
});

// Only the language links may lead to the other language: the language
// script takes a visit from there for the visitor's choice.
test("a link to the other language that isn't a language link fails the check", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<a href="/es">Ver en español</a></footer>',
			),
			page,
		),
	).toEqual([
		"links /es, in the other language, without being a language link",
	]);
	// Other spellings of /es, a marker for the wrong language, and an
	// image map's links are links to Spanish all the same.
	for (const link of [
		'<a href="/e%73">x</a>',
		'<a href="/es.html">x</a>',
		'<a href="/es" hrefLang="en" data-language-link="">x</a>',
		// hreflang alone only describes where a link leads.
		'<a href="/es" hrefLang="es">View services in Spanish</a>',
		'<map name="m"><area href="/es" alt="x"></map>',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${link}</footer>`), page),
		).toHaveLength(1);
	}
	// An SVG link's plain href wins over its xlink:href, as in browsers.
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<svg><a xlink:href="/" href="/es"><text>x</text></a></svg></footer>',
			),
			page,
		),
	).toEqual([
		"links /es, in the other language, without being a language link",
	]);
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<svg><a href="/" xlink:href="/es"><text>x</text></a></svg></footer>',
			),
			page,
		),
	).toEqual([]);
	// An SVG drawing's links, by href or xlink:href.
	for (const link of [
		'<svg><a href="/es"><text>x</text></a></svg>',
		'<svg><a xlink:href="/es"><text>x</text></a></svg>',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${link}</footer>`), page),
		).toEqual([
			"links /es, in the other language, without being a language link",
		]);
	}
	expect(
		checkHtmlPage(html.replace("<head>", '<head><base href="/es">'), page),
	).toContain("has a <base>, which changes where every link leads");
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<a href="/es" hrefLang="es" data-language-link="">Español</a><a href="#services">Services</a></footer>',
			),
			page,
		),
	).toEqual([]);
});

// Her page never names the other studio, even with markup inside the name.
test("a studio page that names the other studio through markup fails the check", async () => {
	const page = pageAt("/bare-skin");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<p>Cherry <b class="x">Glow</b> Studio</p></footer>',
			),
			page,
		),
	).toContain("names Cherry Glow Studio, from the other studio");
	// Or with a ">" inside a quoted value in the markup.
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<p>Cherry <strong title="x > y">Glow</strong> Studio</p></footer>',
			),
			page,
		),
	).toContain("names Cherry Glow Studio, from the other studio");
	// Or in capitals, or inside an address.
	for (const said of [
		"<p>CHERRY GLOW STUDIO</p>",
		'<a href="https://www.instagram.com/cherryglowstudio/">Instagram</a>',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${said}</footer>`), page),
		).toContain("names Cherry Glow Studio, from the other studio");
	}
	// Or in a value, with a no-break space inside the name.
	expect(
		checkHtmlPage(
			html.replace(
				"</head>",
				'<meta property="og:image:alt" content="Cherry&nbsp;Glow Studio"></head>',
			),
			page,
		),
	).toContain("names Cherry Glow Studio, from the other studio");
});

// Nor does her page link the other studio's booking site or profiles, and
// ordinary words that only look like a name, like "bare skin comfortable",
// aren't one.
test("a studio page that links the other studio fails the check, and plain words pass", async () => {
	const bare = pageAt("/bare-skin");
	const bareHtml = fillTemplate(template, bare, await renderPage(bare));
	expect(
		checkHtmlPage(
			bareHtml.replace(
				"</footer>",
				'<a href="https://instagram.com/cherryglow.studioo/">Instagram</a></footer>',
			),
			bare,
		),
	).toContain(
		"links https://www.instagram.com/cherryglow.studioo, from the other studio",
	);
	const cherry = pageAt("/cherry-glow");
	const cherryHtml = fillTemplate(template, cherry, await renderPage(cherry));
	expect(
		checkHtmlPage(
			cherryHtml.replace(
				"</footer>",
				'<a href="https://thebareskinco.square.site/">Book</a></footer>',
			),
			cherry,
		),
	).toContain(
		"links https://thebareskinco.square.site/, from the other studio",
	);
	expect(
		checkHtmlPage(
			cherryHtml.replace(
				"</footer>",
				"<h2>Bare skin</h2><p>Comfortable, and smooth: bare skin comes first.</p></footer>",
			),
			cherry,
		),
	).toEqual([]);
});

/** The check's problems with a page that has more in its footer. */
async function checkedWithFooter(path: string, added: string) {
	const page = pageAt(path);
	const html = fillTemplate(template, page, await renderPage(page));
	return checkHtmlPage(html.replace("</footer>", `${added}</footer>`), page);
}

// Blocks are read apart, accents aside, and addresses by their sites and
// handles.
test("the other studio is read as browsers draw the page and as addresses resolve", async () => {
	// The end of one block and the start of the next aren't one name.
	expect(
		await checkedWithFooter(
			"/cherry-glow",
			"<p>Show off your bare skin</p><h2>Co-owner of Beauty Space Co</h2>",
		),
	).toEqual([]);
	// Nor are lines a Tailwind class makes, as the site writes headlines,
	// and a name on a line of its own is still hers.
	expect(
		await checkedWithFooter(
			"/cherry-glow",
			'<h2><span class="block">Smooth, bare skin</span><span class="lg:block">Co-owner of Beauty Space Co</span></h2>',
		),
	).toEqual([]);
	expect(
		await checkedWithFooter(
			"/bare-skin",
			'<p><span class="block">Meet</span><span class="block">Estefania</span></p>',
		),
	).toContain("names Estefania, from the other studio");
	// An accent doesn't hide her name.
	expect(
		await checkedWithFooter(
			"/es/bare-skin",
			"<p>Pregunta por Estefanía</p>",
		),
	).toContain("names Estefania, from the other studio");
	// Her profile with a port is still hers, and a longer handle isn't.
	expect(
		await checkedWithFooter(
			"/bare-skin",
			'<a href="https://www.instagram.com:443/cherryglow.studioo">Instagram</a>',
		),
	).toContain(
		"links https://www.instagram.com/cherryglow.studioo, from the other studio",
	);
	expect(
		await checkedWithFooter(
			"/cherry-glow",
			'<a href="https://www.instagram.com/_thebareskincoofficial">Instagram</a>',
		),
	).toEqual([]);
	// Her link as a browser reads it, a tab in the address and all.
	expect(
		await checkedWithFooter(
			"/bare-skin",
			'<a href="https://www.instagram.c&#9;om/cherryglow.studioo">Instagram</a>',
		),
	).toContain(
		"links https://www.instagram.com/cherryglow.studioo, from the other studio",
	);
	// Her studio by its short name too.
	expect(
		await checkedWithFooter("/bare-skin", "<p>Ask about Cherry Glow</p>"),
	).toEqual(["names Cherry Glow, from the other studio"]);
	// A name a phone shows on one line, where a wider screen breaks it.
	expect(
		await checkedWithFooter(
			"/bare-skin",
			'<p><span class="lg:block">Cherry Glow</span> <span class="lg:block">Studio</span></p>',
		),
	).toContain("names Cherry Glow Studio, from the other studio");
	// A hyphen continues a word, so "bare skin" and "Co-owner" never make a
	// name, even side by side, as flex items are.
	expect(
		await Promise.all(
			["flex", "md:flex"].map(async (container) =>
				checkedWithFooter(
					"/cherry-glow",
					`<div class="${container}"><span>Show off your bare skin</span><span>Co-owner of Beauty Space Co</span></div>`,
				),
			),
		),
	).toEqual([[], []]);
	// A flex or grid item is a box of its own, so a name in one is read
	// apart from the words in the next, as JSX on separate lines writes
	// them, with no space between. A display: contents wrapper's children
	// are items of its container.
	expect(
		await Promise.all(
			[
				'<div class="flex gap-2"><span>Meet</span><span>Estefania</span></div>',
				'<div class="grid grid-cols-2"><span>Meet</span><span>Estefania</span></div>',
				'<div class="md:inline-flex"><span>Meet</span><span>Estefania</span></div>',
				'<div class="flex"><div class="contents"><span>Ask for</span><span>Estefania</span></div></div>',
			].map(async (added) => checkedWithFooter("/bare-skin", added)),
		),
	).toEqual(
		Array.from({ length: 4 }, () => [
			"names Estefania, from the other studio",
		]),
	);
	// Any page of her booking site counts.
	expect(
		await checkedWithFooter(
			"/cherry-glow",
			'<a href="https://thebareskinco.square.site/s/appointments">Book</a>',
		),
	).toContain(
		"links https://thebareskinco.square.site/, from the other studio",
	);
});

// The build fails when a page links a file or page on this site that it
// doesn't write, so each of these must be found, however it's written.
test.each([
	['<link rel="icon" href="/a.ico">', "/a.ico"],
	["<link rel='icon' href='/b.ico'>", "/b.ico"],
	["<link rel=icon href=/c.ico >", "/c.ico"],
	['<link rel="icon" href="/d.ico?v=2">', "/d.ico"],
	['<link rel="mask-icon" href="/e.svg#logo">', "/e.svg"],
	[`<link rel="icon" href="${siteOrigin}/f.png?v=2#x">`, "/f.png"],
	[`<meta property="og:image" content="${siteOrigin}/g.jpg">`, "/g.jpg"],
	['<img srcset="/h-1.webp 1x, /h-2.webp?v=2 2x">', "/h-2.webp"],
	["<img srcSet='/i-1.webp 480w,/i-2.webp 960w'>", "/i-2.webp"],
	['<link rel="preload" imageSrcSet="/j.webp 1x">', "/j.webp"],
	// Without a space after the comma, the browser reads one address.
	['<img srcSet="/k-1.webp,/k-2.webp 2x">', "/k-1.webp,/k-2.webp"],
	['<img srcSet="/assets/k,3.webp 1x">', "/assets/k,3.webp"],
	['<link rel="icon" href="/../l.ico">', "/l.ico"],
	['<img src="/m%20n.webp">', "/m n.webp"],
	// A file with no extension, and an escaped one.
	['<img src="/assets/absent">', "/assets/absent"],
	['<img src="/assets/absent.%77ebp">', "/assets/absent.webp"],
	['<script type="module" src="/missing-entry"></script>', "/missing-entry"],
	// A tag whose name only starts like style is no style.
	['<style-preview><img src="/o.webp"></style-preview>', "/o.webp"],
	['<meta property="og:audio:secure_url" content="/p.mp3">', "/p.mp3"],
	// Each part of the path is decoded, so %23 is the # in the file's name.
	['<a href="/Beauty%20Space%20%231.pdf">x</a>', "/Beauty Space #1.pdf"],
	// Character references are read as browsers read them.
	['<link rel="author" href="/humans&#46;txt">', "/humans.txt"],
	// A "<!--" inside a script doesn't hide what comes after the script.
	[
		'<script>const s = "<!--";</script><link rel="preload" href="/n.webp"><!-- -->',
		"/n.webp",
	],
])("the build looks for what %s links: %s", async (tag, path) => {
	const page = pageAt("/es/bare-skin");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(linkedPaths(html.replace("</body>", `${tag}</body>`))).toContain(
		path,
	);
});

test("other sites, comments and plain text add nothing to look for", async () => {
	const page = pageAt("/es/bare-skin");
	const html = fillTemplate(template, page, await renderPage(page));
	const paths = linkedPaths(html);
	// What index.html links, the module script's src among them, and the
	// pages this one links, like the Spanish home page.
	expect(paths).toEqual(
		expect.arrayContaining([
			"/src/main.tsx",
			"/favicon.ico",
			"/humans.txt",
			"/es",
		]),
	);
	expect(
		linkedPaths(
			html.replace(
				"</body>",
				[
					'<a href="/es#services">',
					'<!-- <img src="/old.webp"> -->',
					"<script>const markup = '<img src=\"/x.webp\">';</script>",
					'<a href="https://example.com/x.png">',
					'<img src="//example.com/y.png">',
					'<a href="mailto:hola@example.com">',
					'<meta name="viewport" content="width=device-width, initial-scale=1.0">',
					'<meta name="author" content="/u/someone">',
					'<template><img src="/only-when-used.webp"></template>',
					"<img srcSet=\"data:image/svg+xml,%3Csvg%20viewBox='0,0,1,1'%3E 1x\">",
					"</body>",
				].join(""),
			),
		),
	).toEqual(paths);
});

// Netlify serves a page at more than one address, so a relative link
// would lead somewhere different at each.
test.each([
	'<img src="k.webp">',
	'<link rel="icon" href="../l.ico">',
	// No slash after https: resolves against the page's address too.
	'<img src="https:assets/k.webp">',
	// A no-break space isn't trimmed, so what follows it is relative.
	'<img src="&nbsp;https://example.com/k.webp">',
	// An SVG link's xlink:href, when it has no href.
	'<svg><a xlink:href="k.webp"><text>x</text></a></svg>',
])(
	"a page that links %s by a relative address fails the check",
	async (tag) => {
		const page = pageAt("/es/bare-skin");
		const html = fillTemplate(template, page, await renderPage(page));
		expect(
			checkHtmlPage(html.replace("</body>", `${tag}</body>`), page),
		).toEqual([expect.stringMatching(/relative to its own address/u)]);
	},
);

// An SVG link's href wins over its xlink:href, so a fallback it overrides
// links nothing: neither a file to look for nor a relative address.
test("an SVG link's overridden xlink:href links nothing", async () => {
	const page = pageAt("/es/bare-skin");
	const html = fillTemplate(template, page, await renderPage(page));
	const withFallbacks = html.replace(
		"</body>",
		'<svg><a href="/es" xlink:href="/old.svg"><text>x</text></a><a href="/es" xlink:href="k.webp"><text>y</text></a></svg></body>',
	);
	expect(linkedPaths(withFallbacks)).toEqual(linkedPaths(html));
	expect(checkHtmlPage(withFallbacks, page)).toEqual([]);
});

// An element that doesn't belong in a <head> makes browsers end the head
// there, so the title and the tags after it land in the body.
test("an element that ends the head early fails the check", async () => {
	const page = pageAt("/es/bare-skin");
	const html = fillTemplate(template, page, await renderPage(page));
	const endsEarly: unknown = expect.stringMatching(
		/^doesn't close its head with its <\/head>: /u,
	);
	for (const opening of [
		"<div hidden></div>",
		"Beauty Space Co",
		"<link-preview>",
		"</body>",
	]) {
		expect(
			checkHtmlPage(html.replace("<head>", `<head>${opening}`), page),
		).toContainEqual(endsEarly);
	}
	// A <noscript> with text ends the head once scripts are off, and one
	// left open hides the rest of the page.
	expect(
		checkHtmlPage(
			html.replace(
				"<head>",
				"<head><noscript>Booking needs JavaScript.</noscript>",
			),
			page,
		),
	).toContainEqual(
		expect.stringMatching(
			/^doesn't close its head with its <\/head> with scripts off: /u,
		),
	);
	expect(
		checkHtmlPage(html.replace("<head>", "<head><noscript>"), page),
	).toContain("has 0 module scripts, not 1");
	// A template left open takes the rest of the page, the app's script too.
	expect(
		checkHtmlPage(html.replace("<head>", "<head><template>"), page),
	).toContain("has 0 module scripts, not 1");
	// A ">" inside a quoted value is still part of the tag.
	expect(
		checkHtmlPage(
			html.replace(
				"<head>",
				'<head><link rel="stylesheet" href="/s.css" media="(width >= 48rem)"><noscript><link rel="stylesheet" href="/n.css"></noscript>',
			),
			page,
		),
	).toEqual([]);
	// The page must close its head itself, as index.html does: without its
	// </head>, the check can't tell where the head was meant to end.
	expect(checkHtmlPage(html.replace("</head>", ""), page)).toContainEqual(
		endsEarly,
	);
	// A "</head>" inside a script is only text.
	expect(
		checkHtmlPage(
			html.replace(
				"<head>",
				'<head><script>const s = "</head>";</script>',
			),
			page,
		),
	).toEqual([]);
	// Microdata's <meta> belongs in the body.
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<div itemscope itemtype="https://schema.org/BeautySalon"><meta itemprop="priceRange" content="$$"></div></footer>',
			),
			page,
		),
	).toEqual([]);
	// Comments, templates, and what scripts and styles say, aren't elements.
	expect(
		checkHtmlPage(
			html.replace("<head>", "<head><template><div></div></template>"),
			page,
		),
	).toEqual([]);
	expect(
		checkHtmlPage(
			html.replace(
				"<head>",
				'<head><!-- <div></div> --><script>const markup = "<div></div>";</script>',
			),
			page,
		),
	).toEqual([]);
});

test("a not-found page with a canonical address fails the check", async () => {
	const page = pageAt("/404");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(
		checkHtmlPage(
			html.replace(
				"</title>",
				'</title><link rel="canonical" href="https://example.com/"/>',
			),
			page,
		),
	).toContain("is a not-found page, but has a canonical link");
});

test("a template that already holds a page isn't filled again", async () => {
	const page = pageAt("/");
	const once = fillTemplate(template, page, await renderPage(page));
	expect(() => fillTemplate(once, page, { head: "", root: "" })).toThrow(
		/isn't a fresh template/u,
	);
});

// Search engines read meta names and link types in any letter case, and a
// crawler's own meta tag can say noindex too.
test.each([
	'<meta name="ROBOTS" content="noindex">',
	'<meta name="googlebot" content="noindex, follow">',
	'<meta name="robots" content="none">',
])("a real page with %s fails the check", async (tag) => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(
		checkHtmlPage(html.replace("</head>", `${tag}</head>`), page),
	).toContain("is a real page, but tells search engines to skip it");
});

test("a second canonical link, in capitals, fails the check", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(
		checkHtmlPage(
			html.replace(
				"</head>",
				'<link rel="CANONICAL" href="https://example.com/"></head>',
			),
			page,
		),
	).toContain(
		`needs one canonical link to ${siteUrl("/")}, in its head, without hreflang, lang, media or type`,
	);
});

// Search engines take a canonical link only from the head, and Google
// doesn't use one that marks another version of the page, by language,
// medium or type.
test.each<[string, (html: string) => string]>([
	[
		"moved into the body",
		(html) =>
			html.replace(
				/(<link rel="canonical"[^>]*>)(.*)<\/footer>/su,
				"$2$1</footer>",
			),
	],
	...['hreflang="en"', 'lang="en"', 'media="print"', 'type="text/html"'].map(
		(attribute): [string, (html: string) => string] => [
			`with ${attribute}`,
			(html) =>
				html.replace(
					'<link rel="canonical"',
					`<link rel="canonical" ${attribute}`,
				),
		],
	),
])("a canonical link %s fails the check", async (_case, change) => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(change(html)).not.toBe(html);
	expect(checkHtmlPage(change(html), page)).toContain(
		`needs one canonical link to ${siteUrl("/")}, in its head, without hreflang, lang, media or type`,
	);
});

// Other crawlers' robots tags don't keep a page out of search.
test("an AdsBot-Google noindex doesn't fail a real page", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	expect(
		checkHtmlPage(
			html.replace(
				"</head>",
				'<meta name="AdsBot-Google" content="noindex"></head>',
			),
			page,
		),
	).toEqual([]);
});
