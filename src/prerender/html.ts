// Text work for writing pages ahead of time: no React and no Node here,
// so the build and the unit tests share it.
import { defaultTreeAdapter, html as parse5Html, parse } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

import { siteOrigin, siteUrl } from "../config/site.ts";
import type { WaxerKey } from "../config/waxers.ts";
import { waxerAt, waxerKeys, waxers } from "../config/waxers.ts";
import type { HtmlPage } from "../routes/htmlPages.ts";
import { netlifyPath } from "../routes/netlifyPath.ts";
import { namePattern, withoutAccents } from "./names.ts";

// The name matching lives in names.ts, which imports no images, so the
// browser tests can use it too.
export { namePattern, withoutAccents } from "./names.ts";

/** A page as React draws it: what goes in <head>, and what goes in #root. */
export type Rendered = { head: string; root: string };

/** Splits React's whole-document render into its head and #root. */
export function splitRender(html: string): Rendered {
	const [, head, root] =
		/^<!DOCTYPE html><html[^>]*><head>(.*)<\/head><body><div id="root">(.*)<\/div><\/body><\/html>$/su.exec(
			html,
		) ?? [];
	if (head === undefined || root === undefined) {
		throw new Error(
			"React's render isn't a whole document with a #root in its body.",
		);
	}
	return { head, root };
}

// The markers in index.html where a page's own parts go.
const htmlTag = '<html lang="en">';
const headStart = "<!--app-head-->";
const headEnd = "<!--/app-head-->";
const rootTag = '<div id="root"><!--app-html--></div>';

/**
 * A page's HTML file: the built index.html, which already links the
 * fingerprinted script and styles, with this page's language, head tags
 * and body. Nothing else changes, not even whitespace, so the browser
 * finds exactly what React drew.
 */
export function fillTemplate(
	template: string,
	page: HtmlPage,
	{ head, root }: Rendered,
) {
	if (template.includes(headEnd)) {
		throw new Error(
			"index.html isn't a fresh template: it already holds a page. Run vite build first.",
		);
	}
	for (const marker of [htmlTag, headStart, rootTag]) {
		const count = template.split(marker).length - 1;
		if (count !== 1) {
			throw new Error(
				`index.html needs exactly one ${marker}, and has ${String(count)}.`,
			);
		}
	}
	// Functions, so a $ in the page's text is never read as a pattern.
	return template
		.replace(htmlTag, () => `<html lang="${page.language}">`)
		.replace(headStart, () => `${headStart}${head}${headEnd}`)
		.replace(
			rootTag,
			() => `<div id="root" data-page="${page.path}">${root}</div>`,
		);
}

type Document = DefaultTreeAdapterTypes.Document;
type Element = DefaultTreeAdapterTypes.Element;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;
type Template = DefaultTreeAdapterTypes.Template;

/**
 * A page as a browser builds it, by the HTML standard's own rules (parse5):
 * a tag that doesn't belong in the head ends it, a template's content
 * stays apart, and with scripts on, a <noscript> holds only text.
 */
function pageAsBuilt(html: string, scriptingEnabled: boolean) {
	return parse(html, { scriptingEnabled });
}

function isTemplate(element: Element): element is Template {
	return element.tagName === "template" && "content" in element;
}

/** Every element under a node, in order. A template's content isn't part of the page until a script uses it, so it's left out. */
function elementsIn(node: ParentNode): Element[] {
	return node.childNodes.flatMap((child) =>
		defaultTreeAdapter.isElementNode(child)
			? [child, ...elementsIn(child)]
			: [],
	);
}

/** An HTML element named so, like <meta>, and not, say, an SVG drawing's <title>. */
function isHtml(element: Element, name: string) {
	return (
		element.namespaceURI === parse5Html.NS.HTML && element.tagName === name
	);
}

/** An attribute's value, as the browser reads it: references like &amp; decoded. */
function attributeOf(element: Element, name: string) {
	// A plain attribute wins over a namespaced one, like href over an SVG
	// link's xlink:href, as in browsers.
	return (
		element.attrs.find(
			(attribute) =>
				attribute.name === name && attribute.namespace === undefined,
		) ?? element.attrs.find((attribute) => attribute.name === name)
	)?.value;
}

/** A page's <html>, <head> and <body>, which the parser always makes. */
function partsOf(document: Document) {
	const root = elementsIn(document).find((element) =>
		isHtml(element, "html"),
	);
	const children =
		root?.childNodes.filter((child) =>
			defaultTreeAdapter.isElementNode(child),
		) ?? [];
	return {
		root,
		head: children.find((child) => isHtml(child, "head")),
		body: children.find((child) => isHtml(child, "body")),
	};
}

/**
 * The two screen sizes the build reads a page at. Tailwind's classes are
 * mobile-first: at the narrowest screen a class applies on its own or with
 * a max- size, like max-md:block; at the widest, on its own or with a
 * minimum size, like md:block or @xl:block. A line a class ends at one size
 * may run on at the other.
 */
export type Reading = "narrow" | "wide";

/** The CSS display values Tailwind's classes set. */
const displayValues = new Set([
	"block",
	"contents",
	"flex",
	"flow-root",
	"grid",
	"hidden",
	"inline",
	"inline-block",
	"inline-flex",
	"inline-grid",
	"inline-table",
	"list-item",
	"table",
]);

/** Minimum screen sizes, smallest first; a container or arbitrary size ranks after them. */
const screenSizes = ["sm", "md", "lg", "xl", "2xl"];

/**
 * How far a class's variants reach at a reading: 0 for a class on its own,
 * more for wider sizes, so the widest that applies wins. Undefined when it
 * doesn't apply there at rest, like md: at the narrowest, or hover:.
 */
function reach(variants: readonly string[], reading: Reading) {
	let reached = 0;
	for (const variant of variants) {
		const isMaximum = /^@?max-/u.test(variant);
		const isMinimum =
			!isMaximum &&
			(screenSizes.includes(variant) || /^(?:@|min-\[)/u.test(variant));
		if (reading === "wide" && isMinimum) {
			const order = screenSizes.indexOf(variant);
			reached = Math.max(
				reached,
				order === -1 ? screenSizes.length + 1 : order + 1,
			);
		} else if (reading === "narrow" && isMaximum) {
			reached = Math.max(reached, 1);
		} else {
			return undefined;
		}
	}
	return reached;
}

/** The display an element's Tailwind classes give it at a reading, if any. */
function displayOf(element: Element, reading: Reading) {
	let display: string | undefined;
	let best = -1;
	for (const token of (attributeOf(element, "class") ?? "").split(/\s+/u)) {
		const variants = token.split(":");
		const value = variants.pop() ?? "";
		const reached = displayValues.has(value)
			? reach(variants, reading)
			: undefined;
		if (reached !== undefined && reached >= best) {
			display = value;
			best = reached;
		}
	}
	return display;
}

/** Whether an element starts and ends a line of its own at a reading: a block element, or one its Tailwind classes make a block there. */
export function isBlock(element: Element, reading: Reading) {
	const display = displayOf(element, reading);
	return display === undefined
		? blockElements.has(element.tagName)
		: [
				"block",
				"flex",
				"flow-root",
				"grid",
				"hidden",
				"list-item",
				"table",
			].includes(display);
}

/** The displays that lay out an element's children as items. */
const itemLayouts = new Set(["flex", "grid", "inline-flex", "inline-grid"]);

/**
 * Whether an element is a flex or grid item at a reading: a box of its own,
 * so its words never run into the next item's, though JSX on separate lines
 * writes items with no space between. A display: contents parent passes its
 * children to its own container, as browsers lay them out.
 */
export function isItem(element: Element, reading: Reading) {
	let parent = element.parentNode;
	while (
		parent !== null &&
		defaultTreeAdapter.isElementNode(parent) &&
		displayOf(parent, reading) === "contents"
	) {
		parent = parent.parentNode;
	}
	return (
		parent !== null &&
		defaultTreeAdapter.isElementNode(parent) &&
		itemLayouts.has(displayOf(parent, reading) ?? "")
	);
}

/** Elements that start and end a line of their own, as browsers draw them. */
export const blockElements = new Set([
	"address",
	"article",
	"aside",
	"blockquote",
	"body",
	"dd",
	"details",
	"div",
	"dl",
	"dt",
	"figcaption",
	"figure",
	"footer",
	"form",
	"h1",
	"h2",
	"h3",
	"h4",
	"h5",
	"h6",
	"head",
	"header",
	"li",
	"main",
	"nav",
	"ol",
	"p",
	"section",
	"summary",
	"table",
	"td",
	"th",
	"title",
	"tr",
	"ul",
]);

/**
 * Everything a page says at a reading, for the check that a studio's page
 * never names the other: all its text read together, template content
 * included, and each attribute value and comment on its own. A block, like
 * a paragraph, a heading or a span a Tailwind class makes a block there,
 * and a line break each end a line, so the end of one and the start of the
 * next aren't read as one name; inline markup, like Cherry <b>Glow</b>
 * Studio, doesn't. A flex or grid item is set apart by a space: side by
 * side, items read as one line, but each one's words are its own.
 */
export function everythingSaid(node: ParentNode, reading: Reading): string[] {
	const said: string[] = [];
	let text = "";
	const walk = (parent: ParentNode) => {
		for (const child of parent.childNodes) {
			if (defaultTreeAdapter.isTextNode(child)) {
				text += child.value;
			} else if (defaultTreeAdapter.isCommentNode(child)) {
				said.push(child.data);
			} else if (defaultTreeAdapter.isElementNode(child)) {
				said.push(...child.attrs.map((attribute) => attribute.value));
				// Not a space at a line's end: a name's words may have spaces
				// between them, so only the bar keeps two lines apart.
				let around = "";
				if (isBlock(child, reading) || child.tagName === "br") {
					around = "\n|\n";
				} else if (isItem(child, reading)) {
					around = " ";
				}
				text += around;
				walk(child);
				if (isTemplate(child)) {
					walk(child.content);
				}
				text += around;
			}
		}
	};
	walk(node);
	return [text, ...said];
}

/**
 * The addresses in a srcset list, read the way browsers read it: an
 * address runs to the next space (a comma straight after it ends it), and
 * its width or density runs to the next comma outside parentheses. So an
 * address can hold a comma, as a data: address can, and "/a.webp,/b.webp
 * 2x" is one address, as the browser asks for it.
 */
function srcsetAddresses(value: string): string[] {
	const addresses: string[] = [];
	let position = 0;
	const isSpace = (at: number) => /[\t\n\f\r ]/u.test(value.charAt(at));
	while (position < value.length) {
		while (
			position < value.length &&
			(isSpace(position) || value.charAt(position) === ",")
		) {
			position += 1;
		}
		const start = position;
		while (position < value.length && !isSpace(position)) {
			position += 1;
		}
		const address = value.slice(start, position);
		if (address.endsWith(",")) {
			addresses.push(address.replace(/,+$/u, ""));
		} else {
			addresses.push(address);
			let depth = 0;
			while (
				position < value.length &&
				(value.charAt(position) !== "," || depth > 0)
			) {
				if (value.charAt(position) === "(") {
					depth += 1;
				} else if (value.charAt(position) === ")") {
					depth = Math.max(0, depth - 1);
				}
				position += 1;
			}
		}
	}
	return addresses.filter((address) => address !== "");
}

/** The meta tags whose content is an address, rather than text. */
const addressMeta = new Set([
	"og:audio",
	"og:audio:secure_url",
	"og:audio:url",
	"og:image",
	"og:image:secure_url",
	"og:image:url",
	"og:url",
	"og:video",
	"og:video:secure_url",
	"og:video:url",
	"twitter:image",
	"twitter:image:src",
	"twitter:player",
]);

/**
 * An address as a URL parser reads it: control characters and spaces
 * trimmed from the ends, and tabs and newlines dropped. A no-break space
 * isn't trimmed, so " https://…" after one stays relative.
 */
function urlOf(value: string) {
	let start = 0;
	let end = value.length;
	while (start < end && (value.codePointAt(start) ?? 0) <= 0x20) {
		start += 1;
	}
	while (end > start && (value.codePointAt(end - 1) ?? 0) <= 0x20) {
		end -= 1;
	}
	return value.slice(start, end).replaceAll(/[\t\n\r]/gu, "");
}

/**
 * The addresses in an element's attributes: srcset lists hold several, and
 * a meta tag's content is one only for tags like og:image. An SVG element
 * with both href and xlink:href links only its href, as in browsers.
 */
function addressesOf(element: Element): string[] {
	const meta =
		attributeOf(element, "property") ?? attributeOf(element, "name") ?? "";
	const href = attributeOf(element, "href");
	return [
		...(href === undefined ? [] : [urlOf(href)]),
		...element.attrs.flatMap(({ name, value }) => {
			if (name === "srcset" || name === "imagesrcset") {
				return srcsetAddresses(value);
			}
			if (name === "src" || name === "poster") {
				return [urlOf(value)];
			}
			if (
				name === "content" &&
				isHtml(element, "meta") &&
				addressMeta.has(meta.toLowerCase())
			) {
				return [urlOf(value)];
			}
			return [];
		}),
	];
}

/**
 * A path as its file is named: each part decoded, so %20 is a space and
 * %23 a #. An escaped slash stays escaped, and so does a malformed escape:
 * neither names a file.
 */
function decodedPath(pathname: string) {
	return pathname
		.split("/")
		.map((part) => {
			try {
				const decoded = decodeURIComponent(part);
				return decoded.includes("/") ? part : decoded;
			} catch {
				return part;
			}
		})
		.join("/");
}

/**
 * Every element of a page, as it's built with scripts off and on: with
 * scripts off, what a <noscript> holds is elements too.
 */
function allElements(html: string) {
	return [false, true].flatMap((scriptingEnabled) =>
		elementsIn(pageAsBuilt(html, scriptingEnabled)),
	);
}

/** Every address in a page's elements. */
function linkedAddresses(html: string): string[] {
	return allElements(html).flatMap(addressesOf);
}

/**
 * Whether an address depends on the address of the page it's on, like
 * k.webp or ../x.png. Netlify serves each page at more than one address
 * (/es/ as well as /es, and a not-found page anywhere), so such a link
 * would lead somewhere different at each.
 */
function isPathRelative(address: string) {
	if (address === "" || /^[#/?]/u.test(address)) {
		return false;
	}
	// http: or https: without a slash after it resolves like a relative
	// address on a page of the same scheme.
	return (
		!/^[a-z][\d+.a-z-]*:/iu.test(address) ||
		/^https?:(?!\/)/iu.test(address)
	);
}

/**
 * The paths on this site a page links: files like /favicon.ico or
 * /assets/hero-….webp, and pages like /es, for the build to find among
 * the files and pages it writes. It reads the page as a browser does, and
 * drops queries and hashes, which name the same file or page.
 * Relative addresses are left to checkHtmlPage, which rejects them.
 */
export function linkedPaths(html: string): string[] {
	const paths = new Set<string>();
	for (const address of linkedAddresses(html)) {
		const url = isPathRelative(address)
			? null
			: URL.parse(address, `${siteOrigin}/`);
		if (url?.origin === siteOrigin) {
			paths.add(decodedPath(url.pathname));
		}
	}
	return [...paths];
}

/** Whether an element is a canonical link: a <link> whose rel, a list of types, includes canonical. */
function isCanonical(element: Element) {
	return (
		isHtml(element, "link") &&
		(attributeOf(element, "rel") ?? "")
			.toLowerCase()
			.split(/[\t\n\f\r ]+/u)
			.includes("canonical")
	);
}

/** Whether an element sits right in the page's head. */
function isInHead(element: Element) {
	const parent = element.parentNode;
	return (
		parent !== null &&
		defaultTreeAdapter.isElementNode(parent) &&
		isHtml(parent, "head")
	);
}

/** Attributes that make a link point to another version of a page, so Google doesn't use a canonical link that has one. */
const versionAttributes = ["hreflang", "lang", "media", "type"];

/** The robots meta names that search engines read. */
const searchRobots = new Set([
	"bingbot",
	"googlebot",
	"googlebot-news",
	"robots",
]);

/** A path's language, the way the language script and the router read it: Spanish under /es. */
function languageOfPath(pathname: string) {
	return /^\/es(?:\/|\.html\/*$|$)/iu.test(netlifyPath(pathname))
		? "es"
		: "en";
}

/**
 * Other names a studio goes by, which name her as surely as her full one.
 * "Bare Skin" can't be one: on a waxing site it's everyday copy.
 */
const shortNames: Partial<Record<WaxerKey, readonly string[]>> = {
	cherryGlowStudio: ["Cherry Glow"],
};

/** The names a studio's page must never say: the other studio's, short forms included, and the other waxer's. None on a page both share. */
export function otherStudioNames(path: string) {
	const own = waxerAt(path);
	return waxerKeys.flatMap((key) =>
		own === undefined || key === own
			? []
			: [waxers[key].studio]
					.concat(shortNames[key] ?? [])
					.concat(waxers[key].name),
	);
}

/** The web addresses in a text, with or without their scheme: https://www.instagram.com/x, thebareskinco.square.site. */
function addressesIn(text: string): URL[] {
	return Array.from(
		text.matchAll(
			/(?:https?:\/\/)?(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?(?:\/[^\s"'<>()]*)?/giu,
		),
		([found]) => {
			const address = found.replace(/[!,.:;?]+$/u, "");
			return URL.parse(
				/^https?:\/\//iu.test(address) ? address : `https://${address}`,
			);
		},
	).filter((url) => url !== null);
}

/** A site, without www., in lower case. */
function siteOf(url: URL) {
	return url.hostname.replace(/^www\./u, "").toLowerCase();
}

/** An address's first path part, like a profile's handle, decoded, in lower case. */
function handleOf(url: URL) {
	const part =
		url.pathname.split("/").find((segment) => segment !== "") ?? "";
	try {
		return decodeURIComponent(part).toLowerCase();
	} catch {
		return part.toLowerCase();
	}
}

/**
 * What's wrong with a written page, if anything. The build stops on any
 * problem, so Netlify keeps the last good version online.
 */
export function checkHtmlPage(html: string, page: HtmlPage): string[] {
	const problems: string[] = [];
	const scriptsOn = pageAsBuilt(html, true);
	const { root, head, body } = partsOf(scriptsOn);
	const inHead = head === undefined ? [] : elementsIn(head);
	// Names like a meta tag's, and link types, are compared in lower case,
	// as browsers and search engines do.
	const matching = (name: string, attribute: string, value: string) =>
		inHead.filter(
			(element) =>
				isHtml(element, name) &&
				attributeOf(element, attribute)?.toLowerCase() === value,
		);
	/** The content of the one meta tag in the head with this name or property, noting a problem if there isn't exactly one. */
	const single = (attribute: "name" | "property", value: string) => {
		const found = matching("meta", attribute, value);
		if (found.length !== 1) {
			problems.push(
				`has ${String(found.length)} meta ${attribute}="${value}" tags in its head, not 1`,
			);
		}
		return (found[0] && attributeOf(found[0], "content")) ?? "";
	};

	if (!/^<!doctype html>/iu.test(html)) {
		problems.push("doesn't start with <!DOCTYPE html>");
	}
	if (root === undefined || attributeOf(root, "lang") !== page.language) {
		problems.push(`needs <html lang="${page.language}">`);
	}
	// The page closes its head with its own </head>, as index.html does.
	// Text or a tag that doesn't belong in a head ends it sooner, and what
	// follows lands in the body; the parser then never closes the head with
	// that </head>. Scripts on, then off.
	const ended = [true, false].find(
		(scriptingEnabled) =>
			partsOf(
				parse(html, { scriptingEnabled, sourceCodeLocationInfo: true }),
			).head?.sourceCodeLocation?.endTag === undefined,
	);
	if (ended !== undefined) {
		const first = partsOf(pageAsBuilt(html, ended)).body?.childNodes[0];
		const start =
			first === undefined || !defaultTreeAdapter.isElementNode(first)
				? "text"
				: `<${first.tagName}>`;
		problems.push(
			`doesn't close its head with its </head>${ended ? "" : " with scripts off"}: the body starts with ${start}`,
		);
	}
	const titles = inHead
		.filter((element) => isHtml(element, "title"))
		.map((title) => everythingSaid(title, "wide")[0]?.trim() ?? "");
	if (titles.length !== 1 || titles[0] === "") {
		problems.push(
			`has ${String(titles.length)} titles in its head, not 1 with text`,
		);
	}
	if (single("name", "description") === "") {
		problems.push("has an empty description");
	}
	const app = (body === undefined ? [] : elementsIn(body)).find(
		(element) => attributeOf(element, "id") === "root",
	);
	if (app === undefined || attributeOf(app, "data-page") !== page.path) {
		problems.push(`#root isn't marked data-page="${page.path}"`);
	}
	const headings = (app === undefined ? [] : elementsIn(app)).filter(
		(element) => isHtml(element, "h1"),
	).length;
	if (headings !== 1) {
		problems.push(`has ${String(headings)} h1 headings, not 1`);
	}
	// The app's bundle, as the page runs it with scripts on: never in a
	// template, and a <noscript>'s content is only text. It must be a
	// script file from this site, and the build checks that the file is in
	// dist/.
	const scripts = elementsIn(scriptsOn).filter(
		(element) =>
			isHtml(element, "script") &&
			attributeOf(element, "type") === "module",
	);
	const source = urlOf((scripts[0] && attributeOf(scripts[0], "src")) ?? "");
	const sourceUrl = URL.parse(source, `${siteOrigin}/`);
	if (scripts.length !== 1) {
		problems.push(`has ${String(scripts.length)} module scripts, not 1`);
	} else if (source === "") {
		problems.push("has a module script with no src, so React never starts");
	} else if (sourceUrl?.origin !== siteOrigin) {
		problems.push(
			"has a module script from somewhere else, so React never starts",
		);
	} else if (!/\.(?:m?js|tsx?)$/iu.test(sourceUrl.pathname)) {
		problems.push(
			"has a module script that isn't a script file, so React never starts",
		);
	}
	const elements = allElements(html);
	if (elements.some((element) => isHtml(element, "base"))) {
		problems.push("has a <base>, which changes where every link leads");
	}

	for (const address of new Set(
		linkedAddresses(html).filter(isPathRelative),
	)) {
		problems.push(
			`links ${address} relative to its own address, which Netlify varies`,
		);
	}
	// The language script takes a visit from a page in the other language
	// for the visitor's choice, so only language links may lead there:
	// LanguageLink's, which carry its data-language-link marker and the
	// destination's hreflang. hreflang alone could just describe a link.
	const crossings = new Set<string>();
	for (const element of elements) {
		// An SVG drawing's links too, href or xlink:href alike.
		const isLink =
			isHtml(element, "a") ||
			isHtml(element, "area") ||
			(element.namespaceURI === parse5Html.NS.SVG &&
				element.tagName === "a");
		const href = isLink ? urlOf(attributeOf(element, "href") ?? "") : "";
		// Against the page's own address: #services stays on this page.
		const url =
			href === "" || isPathRelative(href)
				? null
				: URL.parse(href, siteUrl(page.path));
		const language =
			url === null ? page.language : languageOfPath(url.pathname);
		if (
			url?.origin === siteOrigin &&
			language !== page.language &&
			(attributeOf(element, "hreflang") !== language ||
				attributeOf(element, "data-language-link") === undefined)
		) {
			crossings.add(url.pathname);
		}
	}
	for (const path of crossings) {
		problems.push(
			`links ${path}, in the other language, without being a language link`,
		);
	}

	// As crawlers read the page, with scripts off. A link's rel is a list of
	// types. Search engines take a canonical link only from the head, and
	// Google doesn't use one with hreflang, lang, media or type: those mark
	// another version of the page.
	const crawled = elementsIn(pageAsBuilt(html, false));
	const canonicals = crawled.filter(isCanonical);
	// A search engine's own robots tag can say noindex too. Other crawlers'
	// tags, like AdsBot-Google's, don't keep a page out of search.
	const noindexes = crawled.filter((element) => {
		const name = attributeOf(element, "name")?.toLowerCase() ?? "";
		const directives = (attributeOf(element, "content") ?? "")
			.toLowerCase()
			.split(/[\s,]+/u);
		return (
			isHtml(element, "meta") &&
			searchRobots.has(name) &&
			(directives.includes("noindex") || directives.includes("none"))
		);
	});
	if (page.status === 200) {
		const address = siteUrl(page.path);
		const [canonical] = canonicals;
		if (
			canonicals.length !== 1 ||
			canonical === undefined ||
			!isInHead(canonical) ||
			versionAttributes.some(
				(name) => attributeOf(canonical, name) !== undefined,
			) ||
			attributeOf(canonical, "href") !== address
		) {
			problems.push(
				`needs one canonical link to ${address}, in its head, without hreflang, lang, media or type`,
			);
		}
		if (single("property", "og:url") !== address) {
			problems.push(`og:url isn't ${address}`);
		}
		single("property", "og:title");
		single("property", "og:description");
		single("name", "twitter:card");
		if (!single("property", "og:image").startsWith(`${siteOrigin}/`)) {
			problems.push(`og:image isn't on ${siteOrigin}`);
		}
		if (noindexes.length > 0) {
			problems.push(
				"is a real page, but tells search engines to skip it",
			);
		}
	} else {
		if (canonicals.length > 0) {
			problems.push("is a not-found page, but has a canonical link");
		}
		if (
			!noindexes.some(
				(element) =>
					attributeOf(element, "name")?.toLowerCase() === "robots",
			)
		) {
			problems.push('needs <meta name="robots" content="noindex">');
		}
	}

	// A studio's page never names the other studio or waxer, at either
	// screen size, not even in its hidden menus, its head or a comment, and
	// not with markup inside the name, like Cherry <b>Glow</b> Studio. Nor
	// does it link her booking site or her profiles.
	const waxer = waxerAt(page.path);
	if (waxer !== undefined) {
		const built = pageAsBuilt(html, false);
		const said = (["narrow", "wide"] as const)
			.flatMap((reading) => everythingSaid(built, reading))
			.map((text) => withoutAccents(text));
		const says = (name: string) =>
			said.some((text) => namePattern(withoutAccents(name)).test(text));
		// Her links as browsers read them, and addresses written out.
		const found = [
			...allElements(html)
				.flatMap(addressesOf)
				.map((address) => URL.parse(address, `${siteOrigin}/`)),
			...said.flatMap((text) => addressesIn(text)),
		].filter((url) => url !== null);
		for (const other of waxerKeys.filter((key) => key !== waxer)) {
			const { studio, name, booking, profiles } = waxers[other];
			// Her studio once, by its full name or, failing that, a short one.
			const studioSaid = [studio, ...(shortNames[other] ?? [])].find(
				says,
			);
			for (const named of [studioSaid, says(name) ? name : undefined]) {
				if (named !== undefined) {
					problems.push(`names ${named}, from the other studio`);
				}
			}
			// Her booking site, anywhere on it, and her profiles, by
			// their handles.
			const bookingSite = siteOf(new URL(booking));
			if (found.some((url) => siteOf(url) === bookingSite)) {
				problems.push(`links ${booking}, from the other studio`);
			}
			for (const profile of Object.values(profiles)) {
				const target = new URL(profile);
				if (
					found.some(
						(url) =>
							siteOf(url) === siteOf(target) &&
							handleOf(url) === handleOf(target),
					)
				) {
					problems.push(`links ${profile}, from the other studio`);
				}
			}
		}
	}
	return problems;
}
