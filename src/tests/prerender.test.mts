import {
	defaultTreeAdapter,
	html as parse5Html,
	parse,
	parseFragment,
} from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";
import { createElement, StrictMode } from "react";
import { prerender } from "react-dom/static";
import { createMemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { readFileSync } from "node:fs";

import { App } from "../App.tsx";
import { siteOrigin, siteUrl, socialLinks } from "../config/site.ts";
import { prerenderPages, renderPage } from "../entryServer.tsx";
import {
	checkHtmlPage,
	classParts,
	fillTemplate,
	isBlock,
	linkedPaths,
	splitRender,
} from "../prerender/html.ts";
import type { Reading } from "../prerender/html.ts";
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

/**
 * A page's lists, as many as there are, and each one that doesn't say
 * role="list", by its classes: each <ul>, <ol> and <menu>, the lists
 * whose bullets Tailwind's reset takes off. The page is read as it's built with
 * scripts off and on, as the build's checks read it: with scripts off, a
 * <noscript>'s lists are lists too. A list both readings find is counted
 * once, by where it starts in the HTML.
 */
function listsIn(html: string) {
	const lists = new Map<number | undefined, string | undefined>();
	const visit = (node: DefaultTreeAdapterTypes.ParentNode) => {
		for (const child of node.childNodes) {
			if (defaultTreeAdapter.isElementNode(child)) {
				const attribute = (name: string) =>
					child.attrs.find((candidate) => candidate.name === name)
						?.value;
				if (
					child.namespaceURI === parse5Html.NS.HTML &&
					["menu", "ol", "ul"].includes(child.tagName)
				) {
					lists.set(
						child.sourceCodeLocation?.startOffset,
						attribute("role") === "list"
							? undefined
							: `<${child.tagName} class="${attribute("class") ?? ""}">`,
					);
				}
				visit(child);
			}
		}
	};
	for (const scriptingEnabled of [false, true]) {
		visit(parse(html, { scriptingEnabled, sourceCodeLocationInfo: true }));
	}
	return {
		total: lists.size,
		unmarked: [...lists.values()].filter((list) => list !== undefined),
	};
}

// Tailwind's reset takes the bullets off every list, and WebKit then tells
// VoiceOver a list without bullets is only a group, unless it says
// role="list". Hidden menus are in the HTML too, so every list is here.
test("every list on every page says it's a list", async () => {
	const found = (await prerenderPages(template)).map(({ file, html }) => ({
		file,
		lists: listsIn(html),
	}));
	expect(
		found.flatMap(({ file, lists }) =>
			lists.unmarked.map((list) => `${file}: ${list}`),
		),
	).toEqual([]);
	expect(found.map(({ lists }) => lists.total)).not.toContain(0);
});

// A list that only shows with JavaScript off is a list all the same, and
// one that shows either way is counted once. A <menu> is a list too.
test("a list in a <noscript> or a <menu> is read as a list too", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	const withFallback = html.replace(
		"</footer>",
		'<ul class="plain"><li>Waxing</li></ul><noscript><ul class="fallback"><li>Book online</li></ul></noscript><menu class="tools"><li>Share</li></menu></footer>',
	);
	expect(listsIn(withFallback)).toEqual({
		total: listsIn(html).total + 3,
		unmarked: [
			'<ul class="plain">',
			'<ul class="fallback">',
			'<menu class="tools">',
		],
	});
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

/** The problem with a <meta name="referrer"> browsers ignore. */
function ignored(content: string) {
	return `has a <meta name="referrer"> that browsers ignore: "${content}"`;
}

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
		// LanguageLink draws an <a>, so only an <a> with its marks is one.
		'<map name="m"><area href="/es" alt="x" hreflang="es" data-language-link=""></map>',
		'<svg><a href="/es" hreflang="es" data-language-link=""><text>x</text></a></svg>',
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
	// A file in Spanish, like a consent form, or a download, opens no page,
	// so it runs no language script.
	for (const link of [
		'<a href="/es/consentimiento.pdf">Consentimiento</a>',
		'<a href="/es" download>Download</a>',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${link}</footer>`), page),
		).toEqual([]);
	}
	// Every link to a page of the site must send the referrer the script
	// reads, in either language: without it, a link home looks like a
	// visit from outside, where a saved Spanish choice applies, and with
	// the origin alone, any page looks like the English home page.
	for (const link of [
		'<a href="/es" hrefLang="es" data-language-link="" rel="noreferrer">Español</a>',
		'<a href="/es" hrefLang="es" data-language-link="" referrerpolicy="origin">Español</a>',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${link}</footer>`), page),
		).toEqual([
			"links /es without sending its own address, which the language script reads to tell where a visit came from",
		]);
	}
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<a href="/" rel="noreferrer">Home</a></footer>',
			),
			page,
		),
	).toEqual([
		"links / without sending its own address, which the language script reads to tell where a visit came from",
	]);
	const spanish = pageAt("/es");
	const spanishHtml = fillTemplate(
		template,
		spanish,
		await renderPage(spanish),
	);
	expect(
		checkHtmlPage(
			spanishHtml.replace(
				"</footer>",
				'<a href="/es/bare-skin" referrerpolicy="Strict-Origin">x</a></footer>',
			),
			spanish,
		),
	).toEqual([
		"links /es/bare-skin without sending its own address, which the language script reads to tell where a visit came from",
	]);
	// Links that open no page of the site, or that keep the address, pass.
	for (const link of [
		'<a href="/es" hrefLang="es" data-language-link="" rel="noopener" referrerpolicy="same-origin">Español</a>',
		'<a href="#services" rel="noreferrer">Services</a>',
		// No page is ever in a frame, so _top and _parent are this page.
		'<a href="#services" target="_top" rel="noreferrer">Services</a>',
		'<a href="#services" target="_Parent" rel="noreferrer">Services</a>',
		'<a href="https://example.com/" rel="noreferrer">Elsewhere</a>',
		'<a href="/es/consentimiento.pdf" rel="noreferrer">PDF</a>',
		'<a href="/" referrerpolicy="unknown-policy">Home</a>',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${link}</footer>`), page),
		).toEqual([]);
	}
	// An SVG link downloads only in some browsers; WebKit opens its page.
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<svg><a href="/es" download=""><text>x</text></a></svg></footer>',
			),
			page,
		),
	).toEqual([
		"links /es, in the other language, without being a language link",
	]);
	// The page's own policy is its last <meta name="referrer"> with one
	// policy browsers know: an empty one or a list after it changes nothing.
	const policies = (...contents: string[]) =>
		checkHtmlPage(
			html.replace(
				"<!--/app-head-->",
				`${contents.map((content) => `<meta name="referrer" content="${content}">`).join("")}<!--/app-head-->`,
			),
			page,
		);
	const dropsAddress =
		"has a referrer policy that drops the page's address, so the language script can't save a choice";
	expect(policies("no-referrer")).toEqual([dropsAddress]);
	expect(policies("Never")).toEqual([dropsAddress]);
	expect(policies("Same-Origin")).toEqual([]);
	// Browsers match a policy exactly: spaces or a list make it no policy,
	// so the one before it stays in effect.
	expect(policies("no-referrer", " same-origin ")).toEqual([
		ignored(" same-origin "),
		dropsAddress,
	]);
	expect(policies("same-origin, no-referrer")).toEqual([
		ignored("same-origin, no-referrer"),
	]);
	// A policy in effect while the language script runs counts, even if
	// another follows it.
	expect(policies("origin", "same-origin")).toEqual([dropsAddress]);
	// Another address of this site redirects, and drops the referrer's path.
	const host = new URL(siteOrigin).hostname;
	for (const alias of [
		`https://www.${host}/es`,
		`http://${host}/es`,
		"https://beautyspaceco.netlify.app/es",
		"https://deploy-preview-1--beautyspaceco.netlify.app/es",
		// The same names written in full, with the dot that ends them.
		`https://${host}./es`,
		`https://www.${host}./es`,
		"https://beautyspaceco.netlify.app./es",
	]) {
		expect(
			checkHtmlPage(
				html.replace(
					"</footer>",
					`<a href="${alias}" hrefLang="es" data-language-link="">Español</a></footer>`,
				),
				page,
			),
		).toEqual([
			`links ${alias}, another address of this site, where the visit arrives without this page's address: link the path itself`,
		]);
	}
	// An empty href is this page, and a jump into a new window, or one it
	// names, opens it.
	for (const link of [
		'<a href="" rel="noreferrer">Again</a>',
		'<a href="#top" target="_blank" rel="noreferrer">Top</a>',
		'<a href="#top" target="top" rel="noreferrer">Top</a>',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${link}</footer>`), page),
		).toEqual([
			"links / without sending its own address, which the language script reads to tell where a visit came from",
		]);
	}
	// An object's data is an address like any other.
	expect(
		checkHtmlPage(
			html.replace("</footer>", '<object data="es"></object></footer>'),
			page,
		),
	).toContain("links es relative to its own address, which Netlify varies");
	// A page of the site in a frame runs the language script there; other
	// sites and files don't, and neither does an empty src or one srcdoc
	// replaces, though srcdoc is markup the checks don't read.
	const srcdoc =
		"has an iframe with srcdoc, whose links and frames the build doesn't check: put that content on the page itself";
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<iframe src="/es" title="x"></iframe><iframe src="https://example.com/" title="y"></iframe><object data="/assets/x.pdf"></object><iframe src="" title="z"></iframe><iframe src="/" srcdoc="<p>x</p>" title="w"></iframe></footer>',
			),
			page,
		),
	).toEqual([
		"embeds /es, a page of this site, where the language script would run inside the frame",
		srcdoc,
	]);
	// Its links, frames and addresses would otherwise pass unread.
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<iframe title="x" srcdoc="<iframe src=/es></iframe><a href=/es target=_top>Español</a><a href=es>x</a><img src=k.webp>"></iframe></footer>',
			),
			page,
		),
	).toEqual([srcdoc]);
});

/** The problem with a file on another address of this site. */
function elsewhere(address: string) {
	return `uses ${address}, another address of this site, which can serve another deploy's file without the build checking it: use the path, or this site's own address`;
}

// A file, a frame or a link preview's image on another address of this
// site can come from another deploy, and the build never looks for it
// among the files it writes.
test("a file on another address of this site fails the check", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	const host = new URL(siteOrigin).hostname;
	for (const [tag, address] of [
		[
			'<link rel="stylesheet" href="https://deploy-preview-1--beautyspaceco.netlify.app/assets/x.css">',
			"https://deploy-preview-1--beautyspaceco.netlify.app/assets/x.css",
		],
		[
			'<img src="https://beautyspaceco.netlify.app/missing.webp" alt="">',
			"https://beautyspaceco.netlify.app/missing.webp",
		],
		[
			`<img srcset="https://www.${host}/a.webp 2x" alt="">`,
			`https://www.${host}/a.webp`,
		],
		[
			`<video poster="http://${host}/p.webp"></video>`,
			`http://${host}/p.webp`,
		],
		[
			`<object data="https://${host}./x.pdf"></object>`,
			`https://${host}./x.pdf`,
		],
		[
			'<iframe src="https://beautyspaceco.netlify.app/es" title="x"></iframe>',
			"https://beautyspaceco.netlify.app/es",
		],
		[
			'<svg><image href="//beautyspaceco.netlify.app/x.svg"></image></svg>',
			"https://beautyspaceco.netlify.app/x.svg",
		],
	] as const) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${tag}</footer>`), page),
		).toEqual([elsewhere(address)]);
	}
	expect(
		checkHtmlPage(
			html.replace(
				/(property="og:image" content=")[^"]*"/u,
				'$1https://beautyspaceco.netlify.app/og.png"',
			),
			page,
		),
	).toEqual([
		elsewhere("https://beautyspaceco.netlify.app/og.png"),
		`og:image isn't on ${siteOrigin}`,
	]);
});

/** The problem with a frame whose address, by its scheme, holds what it shows. */
function inlineFrame(scheme: string) {
	return `has a frame with a ${scheme}: address, whose content the build doesn't check: put that content on the page itself`;
}

// What a frame shows from a data: address, of any type, or from a
// javascript: one is markup the checks don't read, as srcdoc is. An
// image's data: address is only an image.
test("a frame whose address holds its content fails the check", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	for (const frame of [
		'<iframe title="x" src="data:text/html,<a href=/es target=_top>Español</a>"></iframe>',
		'<object data="DATA:image/svg+xml,<svg></svg>"></object>',
		'<embed src=" data:text/plain,x">',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${frame}</footer>`), page),
		).toEqual([inlineFrame("data")]);
	}
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				`<iframe title="x" src="java&#9;script:'<a href=/es target=_top>Español</a>'"></iframe></footer>`,
			),
			page,
		),
	).toEqual([inlineFrame("javascript")]);
	expect(
		checkHtmlPage(
			html.replace(
				"</footer>",
				'<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></footer>',
			),
			page,
		),
	).toEqual([]);
});

// CSS loads files too: a style attribute's url(), a <style>'s url() or
// @import, an image-set()'s string, and a table's old background
// attribute. CSS is read by its own rules, so escapes are decoded, and a
// comment or another string loads nothing.
test("a file that CSS loads is checked like any other", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	const host = new URL(siteOrigin).hostname;
	const add = (tag: string) => html.replace("</footer>", `${tag}</footer>`);
	for (const [tag, address] of [
		[
			'<div style="background-image: url(https://beautyspaceco.netlify.app/x.webp)"></div>',
			"https://beautyspaceco.netlify.app/x.webp",
		],
		[
			`<style>footer { background: URL( 'https://www.${host}/y.webp' ) }</style>`,
			`https://www.${host}/y.webp`,
		],
		[
			`<style>@import "http://${host}/z.css";</style>`,
			`http://${host}/z.css`,
		],
		[
			'<table background="https://beautyspaceco.netlify.app/t.webp"></table>',
			"https://beautyspaceco.netlify.app/t.webp",
		],
		[
			`<style>@import"https://www.${host}/fixture.css";</style>`,
			`https://www.${host}/fixture.css`,
		],
		[
			"<div style='background: image-set(\"https://beautyspaceco.netlify.app/i.webp\" 1x)'></div>",
			"https://beautyspaceco.netlify.app/i.webp",
		],
		[
			"<style>footer { background: \\75rl(https://beautyspaceco.netlify.app/u.webp) }</style>",
			"https://beautyspaceco.netlify.app/u.webp",
		],
	] as const) {
		expect(checkHtmlPage(add(tag), page)).toEqual([elsewhere(address)]);
	}
	for (const tag of [
		"<style>/* url(https://beautyspaceco.netlify.app/retired.webp) */</style>",
		'<div style="/* url(https://beautyspaceco.netlify.app/c.webp) */ color: red"></div>',
		'<style>footer::after { content: "url(https://beautyspaceco.netlify.app/s.webp)" }</style>',
	]) {
		expect(checkHtmlPage(add(tag), page)).toEqual([]);
	}
	expect(
		checkHtmlPage(add('<div style="background: url(k.webp)"></div>'), page),
	).toEqual([
		"links k.webp relative to its own address, which Netlify varies",
	]);
	expect(
		linkedPaths(
			add('<div style="background: url(/assets/gone.webp)"></div>'),
		),
	).toContain("/assets/gone.webp");
	expect(
		linkedPaths(
			add('<div style="background: url(/assets/\\66 oo.webp)"></div>'),
		),
	).toContain("/assets/foo.webp");
	// Browsers draw no background for a div's attribute.
	expect(checkHtmlPage(add('<div background="k.webp"></div>'), page)).toEqual(
		[],
	);
});

// A meta refresh moves the visitor with no link they chose: from the head,
// or, with JavaScript off, from a <noscript> in it.
test("a meta refresh fails the check", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	for (const meta of [
		'<meta http-equiv="refresh" content="0;url=/es">',
		'<noscript><meta http-equiv="Refresh" content="30"></noscript>',
	]) {
		expect(
			checkHtmlPage(html.replace("</head>", `${meta}</head>`), page),
		).toEqual([
			"has a meta refresh, which moves the visitor without a link they chose: link the page instead",
		]);
	}
});

// A javascript: address runs a script, which can open any page.
test("a javascript: link or form fails the check", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	for (const tag of [
		`<a href="javascript:location.href='/es'">Español</a>`,
		'<a href=" JAVASCRIPT:void(0)">Menu</a>',
		'<form action="javascript:history.back()"><button>Back</button></form>',
	]) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${tag}</footer>`), page),
		).toEqual([
			"links a javascript: address, which runs a script the build doesn't check: link the page itself",
		]);
	}
});

/** The problem with a visit to the other language that isn't a language link's. */
function crossing(path: string) {
	return `links ${path}, in the other language, without being a language link`;
}

/** The problem with a visit that doesn't send the page's own address. */
function silent(path: string) {
	return `links ${path} without sending its own address, which the language script reads to tell where a visit came from`;
}

// Sending a form opens a page, at its action or a button's formaction, so
// it follows a link's rules: the page's own address sent, and no other
// language, since a form is never a language link. A form is sent as
// browsers send it: by each button it owns, with the button's formmethod
// and formaction in place of its own, which is also how Enter in a field
// sends it, or by itself when it owns none.
test("a form follows a link's rules", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	const host = new URL(siteOrigin).hostname;
	for (const [form, problems] of [
		['<form action="/es"><button>Ir</button></form>', [crossing("/es")]],
		[
			'<form><button formaction="/es/cherry-glow">Ir</button></form>',
			[crossing("/es/cherry-glow")],
		],
		[
			'<form><input type="image" alt="Ir" src="/favicon.ico" formaction="/es"></form>',
			[crossing("/es")],
		],
		[
			'<form action="/" rel="noreferrer"><button>Again</button></form>',
			[silent("/")],
		],
		// A button sends the form where its formaction says, and nothing
		// else sends a form that has one.
		[
			'<form rel="noreferrer"><button formaction="/bare-skin">Go</button></form>',
			[silent("/bare-skin")],
		],
		[
			`<form action="https://www.${host}/"><button>Go</button></form>`,
			[
				`links https://www.${host}/, another address of this site, where the visit arrives without this page's address: link the path itself`,
			],
		],
		[
			'<form action="thanks"><button>Go</button></form>',
			["links thanks relative to its own address, which Netlify varies"],
		],
		// A button sends the form its form attribute names, wherever it is:
		// the first element with that id, if that's a form, and no form if
		// it isn't. A button without a form does nothing.
		[
			'<form id="booking" rel="noreferrer"></form><button form="booking" formaction="/bare-skin">Go</button>',
			[silent("/bare-skin")],
		],
		[
			'<form rel="noreferrer" action="/bare-skin"><button form="none" formaction="/cherry-glow">Go</button></form>',
			[silent("/bare-skin")],
		],
		[
			'<div id="booking"></div><form id="booking"></form><button form="booking" formaction="/es">Ir</button>',
			[],
		],
		['<button formaction="/es">Ir</button>', []],
		// Each reading of the page has its own forms: a dialog form that
		// only the page without JavaScript has doesn't own the button
		// that the page with JavaScript sends to Spanish.
		[
			'<noscript><form id="booking" method="dialog"></form></noscript><form id="booking"></form><button form="booking" formaction="/es">Ir</button>',
			[crossing("/es")],
		],
		// A button's formmethod sends a dialog's form to its action, as
		// Enter in its field does.
		[
			'<form method="dialog" action="/es"><input name="q"><button formmethod="get">Ir</button></form>',
			[crossing("/es")],
		],
		[
			'<form method="dialog" action="/es"><button formmethod="sideways">Ir</button></form>',
			[crossing("/es")],
		],
		// A language link's marks don't make a form one.
		[
			'<form action="/es" hreflang="es" data-language-link><button>Ir</button></form>',
			[crossing("/es")],
		],
		// A form in the page's language, buttons that don't send one, and
		// forms that only close their dialog.
		['<form action="/bare-skin"><button>Go</button></form>', []],
		[
			'<form method="DIALOG" action="/es" rel="noreferrer"><button>Close</button></form>',
			[],
		],
		[
			'<form><button formmethod="dialog" formaction="/es">Close</button></form>',
			[],
		],
		[
			'<form><button type="button" formaction="/es">Ir</button><button type="reset" formaction="/es">Clear</button><input type="text" formaction="/es"></form>',
			[],
		],
	] as const) {
		expect(
			checkHtmlPage(html.replace("</footer>", `${form}</footer>`), page),
		).toEqual(problems);
	}
	// The files the build looks for are where forms are sent, and not an
	// action that only a dialog's form names, which nothing opens.
	const add = (form: string) => html.replace("</footer>", `${form}</footer>`);
	expect(
		linkedPaths(
			add('<form action="/assets/sent.html"><button>Go</button></form>'),
		),
	).toContain("/assets/sent.html");
	expect(
		linkedPaths(
			add(
				'<form method="dialog" action="/assets/closed.html"><button>Close</button></form>',
			),
		),
	).not.toContain("/assets/closed.html");
	expect(
		linkedPaths(
			add('<form method="dialog" action="/assets/empty.html"></form>'),
		),
	).not.toContain("/assets/empty.html");
});

/** The headers netlify.toml sets on every file Netlify serves: the [headers.values] of its for = "/*" rule. */
function headersOnEveryFile() {
	const tables = readFileSync(
		new URL("../../netlify.toml", import.meta.url),
		"utf8",
	).split(/^(?=\[)/mu);
	const rule = tables.findIndex(
		(table) =>
			table.startsWith("[[headers]]") &&
			/^\s*for\s*=\s*"\/\*"\s*$/mu.test(table),
	);
	const values = rule === -1 ? "" : (tables[rule + 1] ?? "");
	return values.startsWith("[headers.values]") ? values : "";
}

// The checks take a jump to _parent or _top for one within the page, and
// leave a file of the site shown in a frame, like an SVG drawing, unread.
// Both hold only because Netlify sends every file it serves with
// X-Frame-Options: DENY, which keeps the whole site out of frames.
test("netlify.toml keeps every file of the site out of frames", () => {
	expect(headersOnEveryFile()).toMatch(
		/^\s*X-Frame-Options\s*=\s*"DENY"\s*$/mu,
	);
});

// A link preview's image must be an image.
test("og:image must name an image file", async () => {
	const page = pageAt("/");
	const html = fillTemplate(template, page, await renderPage(page));
	const swapped = html.replace(
		/(property="og:image" content=")[^"]*"/u,
		`$1${siteOrigin}/humans.txt"`,
	);
	expect(checkHtmlPage(swapped, page)).toEqual([
		`og:image ${siteOrigin}/humans.txt isn't an image file`,
	]);
});

// A link preview needs its words, and the large card that fits its
// image: an emptied title, description or image text fails the check, and
// so does a smaller card.
test("a page's link preview needs its words and the large card", async () => {
	const page = pageAt("/es/bare-skin");
	const html = fillTemplate(template, page, await renderPage(page));
	const emptied = (name: string, left: string) =>
		html.replace(
			new RegExp(`((?:property|name)="${name}" content=")[^"]*"`, "u"),
			`$1${left}"`,
		);
	for (const [name, left] of [
		["og:title", ""],
		["og:description", " "],
		["og:image:alt", ""],
		["twitter:image:alt", "  "],
	] as const) {
		expect(checkHtmlPage(emptied(name, left), page)).toEqual([
			`has an empty ${name}`,
		]);
	}
	for (const card of ["summary", ""]) {
		expect(checkHtmlPage(emptied("twitter:card", card), page)).toEqual([
			'needs twitter:card "summary_large_image"',
		]);
	}
	expect(checkHtmlPage(html, page)).toEqual([]);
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

/** Cherry Glow Studio's Instagram, as the site links it. */
const cherryInstagram = socialLinks.cherryGlowStudio.instagram;

/** Its handle, the part after instagram.com/. */
const cherryHandle = new URL(cherryInstagram).pathname.slice(1);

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
				`<a href="https://instagram.com/${cherryHandle}/">Instagram</a></footer>`,
			),
			bare,
		),
	).toContain(`links ${cherryInstagram}, from the other studio`);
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

/** A <span> with these classes, as parse5 reads it. */
function spanWith(classes: string) {
	const [span] = parseFragment(
		`<span class="${classes}">x</span>`,
	).childNodes;
	if (span === undefined || !defaultTreeAdapter.isElementNode(span)) {
		throw new Error("No span parsed.");
	}
	return span;
}

// Which of an element's classes sets its display is decided as Tailwind's
// CSS decides it, whatever order the classes are in (Tailwind 4.3's
// output, checked by compiling these classes): sizes by length within a
// unit, px before rem, screens before containers, and ! beats the rest.
test.each<[string, Reading, boolean]>([
	["block min-[64rem]:inline min-[48rem]:block", "wide", false],
	["block min-[48rem]:block min-[64rem]:inline", "wide", false],
	["min-md:block", "wide", true],
	["min-md:block", "narrow", false],
	["block lg:inline!", "wide", false],
	["lg:inline! xl:block", "wide", false],
	["block lg:!inline", "wide", false],
	["md:block min-[900px]:inline", "wide", true],
	["max-lg:block max-md:inline", "narrow", false],
	["max-md:inline max-lg:block", "narrow", false],
	["@md:block @lg:inline", "wide", false],
	["@lg:inline @md:block", "wide", false],
	["@max-lg:block @max-md:inline", "narrow", false],
	["@max-md:inline @max-lg:block", "narrow", false],
	["lg:block @sm:inline", "wide", false],
	["md:max-lg:block", "wide", false],
	["md:max-lg:block", "narrow", false],
	["hover:block", "wide", false],
	// Two at the same size: the later class name, as text, wins.
	["block lg:inline lg:block", "wide", false],
	["block lg:block lg:inline", "wide", false],
	// Stacked sizes sort as a set, after the sizes they hold.
	["lg:block sm:lg:inline", "wide", false],
	["sm:lg:inline lg:block", "wide", false],
	["sm:lg:inline xl:block", "wide", true],
	["xl:block sm:lg:inline", "wide", true],
	["lg:md:inline md:lg:block", "wide", true],
	["md:lg:block lg:md:inline", "wide", true],
	// A container's bare arbitrary size.
	["block @[50rem]:inline", "wide", false],
	// A size given twice counts once, so these sort with md: by name.
	["block md:min-[48rem]:block min-md:inline", "wide", false],
	["min-md:inline md:min-[48rem]:block block", "wide", false],
	["md:md:block md:inline", "wide", true],
	["md:inline md:md:block", "wide", true],
	// A container's bracketed name is a name too, and a backslash keeps a
	// colon in it, as Tailwind reads it.
	["block @md/[footer]:inline", "wide", false],
	["block @md/[foo\\:bar]:inline", "wide", false],
	["@md/[foo\\:bar]:block", "wide", true],
	// A colon left bare in a name or a size makes CSS browsers drop.
	["inline @md/[baz:qux]:block", "wide", false],
	["inline @max-md/[baz:qux]:block", "narrow", false],
	["inline @[50rem:x]:block", "wide", false],
	// Two named containers of one size sort by name too.
	["@md/b:inline @md/a:block", "wide", false],
	["@md/a:block @md/b:inline", "wide", false],
	// A name is split off as Tailwind splits it, so an escaped bracket
	// stays in it. Tailwind writes the name as it is, a bracketed one's
	// underscores as spaces, and browsers drop a rule whose name isn't an
	// identifier (checked in Chromium and WebKit): a.b, 1x, my name,
	// var(--x) for (--x), none, and a/b after a second slash.
	["inline @md/[a\\]b]:block", "wide", true],
	["inline @[50rem]/[a\\]b]:block", "wide", true],
	["inline @md/sidebar:block", "wide", true],
	["inline @md/[my\\_name]:block", "wide", true],
	["inline @md/a.b:block", "wide", false],
	["inline @md/1x:block", "wide", false],
	["inline @md/[my_name]:block", "wide", false],
	["inline @md/(--x):block", "wide", false],
	["inline @md/none:block", "wide", false],
	["inline @md/[a/b]:block", "wide", false],
	["inline @md/a/b:block", "wide", false],
	// And "not" is no name: @md/not is @container not (width >= 28rem),
	// which applies below 28rem.
	["inline @md/not:block", "wide", false],
	["inline @md/not:block", "narrow", true],
	["inline @max-md/not:block", "wide", true],
])(
	"a span with %s ends a line at the %s reading: %s",
	(classes, reading, ends) => {
		expect(isBlock(spanWith(classes), reading)).toBe(ends);
	},
);

// Tailwind splits a class at each colon, but not at one inside brackets,
// parentheses, braces or quotes, nor at one after a backslash (Tailwind
// 4.3's segment() gives each of these).
test.each<[string, string[]]>([
	["md:hover:block", ["md", "hover", "block"]],
	["@md/[foo\\:bar]:inline", ["@md/[foo\\:bar]", "inline"]],
	["[&:hover]:block", ["[&:hover]", "block"]],
	["supports-(display:grid):grid", ["supports-(display:grid)", "grid"]],
	["{a:b}:block", ["{a:b}", "block"]],
	["a'b:c'd:block", ["a'b:c'd", "block"]],
	// A backslash keeps the next colon, bracket or quote from counting,
	// but a backslash it escapes keeps nothing.
	["a\\:b:block", ["a\\:b", "block"]],
	["[a\\]:b]:block", ["[a\\]:b]", "block"]],
	["a'b\\':c':block", ["a'b\\':c'", "block"]],
	["a\\\\:block", ["a\\\\", "block"]],
	// A bracket that closes nothing changes nothing, and a quote that's
	// never closed runs to the end.
	["a]:block", ["a]", "block"]],
	["a'b:block", ["a'b:block"]],
	["block", ["block"]],
])("Tailwind splits %s into %j", (token, parts) => {
	expect(classParts(token)).toEqual(parts);
});

// A name split across spans that are lines only at some sizes still counts
// where they run on: here at 64rem and wider, in either class order.
test("the build reads responsive classes in Tailwind's order", async () => {
	const results = await Promise.all(
		[
			"block min-[64rem]:inline min-[48rem]:block",
			"block min-[48rem]:block min-[64rem]:inline",
			"block lg:inline lg:block",
			"block lg:block lg:inline",
			"block md:min-[48rem]:block min-md:inline",
			"block @md/[footer]:inline",
		].map(async (classes) =>
			checkedWithFooter(
				"/bare-skin",
				`<p><span class="${classes}">Cherry</span><span class="${classes}">Glow Studio</span></p>`,
			),
		),
	);
	for (const problems of results) {
		expect(problems).toContain(
			"names Cherry Glow Studio, from the other studio",
		);
	}
});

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
			`<a href="https://www.instagram.com:443/${cherryHandle}">Instagram</a>`,
		),
	).toContain(`links ${cherryInstagram}, from the other studio`);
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
			`<a href="https://www.instagram.c&#9;om/${cherryHandle}">Instagram</a>`,
		),
	).toContain(`links ${cherryInstagram}, from the other studio`);
	// Her studio by its short name too.
	expect(
		await checkedWithFooter("/bare-skin", "<p>Ask about Cherry Glow</p>"),
	).toEqual(["names Cherry Glow, from the other studio"]);
	// A hyphen after a name doesn't hide it: only a final "Co" runs on into
	// a word like co-owner.
	expect(
		await Promise.all(
			[
				"<p>Cherry Glow-inspired brows</p>",
				"<p>Estefania-approved brows</p>",
			].map(async (added) => checkedWithFooter("/bare-skin", added)),
		),
	).toEqual([
		["names Cherry Glow, from the other studio"],
		["names Estefania, from the other studio"],
	]);
	// Only an everyday co- word, like co-owner, takes the "Co" of Bare Skin
	// Co, with any hyphen; branded wording keeps the name.
	expect(
		await Promise.all(
			[
				"<p>Bare Skin Co-approved aftercare</p>",
				"<p>Show off your bare skin</p><h2>Co\u2011owner of Beauty Space Co</h2>",
				"<p>Smooth, bare skin</p><p>Co-founder Estefania</p>",
			].map(async (added) => checkedWithFooter("/cherry-glow", added)),
		),
	).toEqual([["names Bare Skin Co, from the other studio"], [], []]);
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
	['<object data="/missing.pdf"></object>', "/missing.pdf"],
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
