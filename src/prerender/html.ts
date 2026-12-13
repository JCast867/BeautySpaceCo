// Text work for writing pages ahead of time, with no React and no files,
// so the build and the unit tests share it.
import { transform, transformStyleAttribute } from "lightningcss";
import { defaultTreeAdapter, html as parse5Html, parse } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";

import { netlifyHost, siteOrigin, siteUrl } from "../config/site.ts";
import { waxerAt, waxerKeys, waxers } from "../config/waxers.ts";
import type { HtmlPage } from "../routes/htmlPages.ts";
import { netlifyPath } from "../routes/netlifyPath.ts";
import {
	namePattern,
	namesOfStudio,
	namesOtherThan,
	withoutAccents,
} from "./names.ts";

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

/**
 * Tailwind's screen sizes: md: means a screen at least 48rem wide.
 * src/tests/breakpoints.test.mts checks them against Tailwind's theme.
 */
export const screenSizes = new Map([
	["sm", "40rem"],
	["md", "48rem"],
	["lg", "64rem"],
	["xl", "80rem"],
	["2xl", "96rem"],
]);

/** Tailwind's container sizes: @md: means a container at least 28rem wide. */
export const containerSizes = new Map([
	["3xs", "16rem"],
	["2xs", "18rem"],
	["xs", "20rem"],
	["sm", "24rem"],
	["md", "28rem"],
	["lg", "32rem"],
	["xl", "36rem"],
	["2xl", "42rem"],
	["3xl", "48rem"],
	["4xl", "56rem"],
	["5xl", "64rem"],
	["6xl", "72rem"],
	["7xl", "80rem"],
]);

/** The brackets a class's colons can sit inside, each with what closes it. */
const closingBrackets = new Map([
	["(", ")"],
	["[", "]"],
	["{", "}"],
]);

/**
 * A text split as Tailwind splits a class and its variants, with its own
 * segment(), ported from Tailwind 4.3: at each separator outside brackets,
 * parentheses, braces and quotes, and not at one after a backslash.
 */
function segments(text: string, separator: string): string[] {
	const parts: string[] = [];
	// What closes each bracket still open, the innermost last.
	const open: string[] = [];
	let start = 0;
	for (let at = 0; at < text.length; at += 1) {
		const character = text.charAt(at);
		const closer = closingBrackets.get(character);
		if (character === separator && open.length === 0) {
			parts.push(text.slice(start, at));
			start = at + 1;
		} else if (character === "\\") {
			// The next character is only itself.
			at += 1;
		} else if (character === '"' || character === "'") {
			// A quoted string runs to the same quote, skipping escapes.
			at += 1;
			while (at < text.length && text.charAt(at) !== character) {
				at += text.charAt(at) === "\\" ? 2 : 1;
			}
		} else if (closer !== undefined) {
			open.push(closer);
		} else if (character === open.at(-1)) {
			open.pop();
		}
	}
	parts.push(text.slice(start));
	return parts;
}

/**
 * A class's variants, then its utility, split at its colons as Tailwind
 * splits them. A colon in a bracket stays in, and so does one after a
 * backslash: a container named foo\:bar takes the variant @md/[foo\:bar].
 */
export function classParts(token: string): string[] {
	return segments(token, ":");
}

/** A CSS escape: a backslash, then up to six hex digits and a space, or any other character but a line break. */
const cssEscape = String.raw`\\(?:[\da-f]{1,6}[\t\n\f\r ]?|[^\n\f\r\da-f]|$)`;

/** A CSS identifier: letters, digits, _ and -, and escapes, but not a digit first. */
const cssIdentifier = new RegExp(
	String.raw`^(?:--|-?(?:[a-z_\u{80}-\u{10FFFF}]|${cssEscape}))(?:[\w\u{80}-\u{10FFFF}-]|${cssEscape})*$`,
	"iu",
);

/** Identifiers that can't name a container, in any letter case. */
const notContainerNames = new Set([
	"and",
	"default",
	"inherit",
	"initial",
	"none",
	"or",
	"revert",
	"revert-layer",
	"unset",
]);

/**
 * The container a size variant names after its slash, as in @md/sidebar
 * or @md/[sidebar], as Tailwind writes it into its CSS: as it is, with a
 * bracketed name's underscores as spaces (and \_ as an underscore).
 * Undefined when browsers can't read it as a name and drop the rule, as
 * for @md/a.b, @md/1x, @md/[my_name] or @md/(--x), which Tailwind writes
 * as var(--x). Checked in Chromium and WebKit.
 */
function containerName(modifier: string) {
	let name: string | undefined;
	if (modifier.startsWith("[") && modifier.endsWith("]")) {
		name = modifier
			.slice(1, -1)
			.replaceAll(/\\_|_/gu, (found) => (found === "_" ? " " : "_"));
	} else if (/^[\w.%-]+$/u.test(modifier)) {
		name = modifier;
	}
	return name !== undefined &&
		cssIdentifier.test(name) &&
		!notContainerNames.has(name.toLowerCase())
		? name
		: undefined;
}

/**
 * The size a variant asks for: a screen's or, with @, a container's, at
 * least (md:, min-md:, min-[50rem]:, @md:, @[50rem]:) or below (max-md:,
 * @max-md:) a length. Undefined for any other variant, like hover:, which
 * doesn't apply at rest.
 */
function sizeOf(variant: string) {
	// A colon left bare in a container's name or a size, as in
	// @md/[baz:qux] or @[50rem:x], makes CSS that browsers drop; one after
	// a backslash, as in @md/[foo\:bar], is part of the name.
	if (/(?:^|[^\\])(?:\\\\)*:/u.test(variant)) {
		return undefined;
	}
	const isContainer = variant.startsWith("@");
	// A container's name, after a slash, doesn't change its size. It's
	// split off as Tailwind splits it, so @md/[a\]b] names a\]b, and it has
	// to be one browsers read. The name "not" turns the size around:
	// Tailwind writes @md/not as @container not (width >= 28rem).
	let rest = variant;
	let turned = false;
	if (isContainer) {
		const [size = "", modifier, extra] = segments(variant.slice(1), "/");
		const name = modifier === undefined ? "" : containerName(modifier);
		if (extra !== undefined || name === undefined) {
			return undefined;
		}
		rest = size;
		turned = name.toLowerCase() === "not";
	}
	const [, bound, size = ""] = /^(?:(min|max)-)?(.+)$/u.exec(rest) ?? [];
	// A screen's arbitrary length needs min- or max-, as in min-[50rem]; a
	// container's may stand alone, as in @[50rem].
	const arbitrary = /^\[(.+)\]$/u.exec(size)?.[1];
	let length = (isContainer ? containerSizes : screenSizes).get(size);
	if (arbitrary !== undefined) {
		length = bound === undefined && !isContainer ? undefined : arbitrary;
	}
	return length === undefined
		? undefined
		: {
				query: isContainer ? 2 : 1,
				isMinimum: bound !== "max",
				// Where it applies: from its length up, for a minimum, unless
				// "not" turns it around.
				appliesAbove: (bound !== "max") !== turned,
				length,
			};
}

/**
 * Where a size variant sorts among Tailwind's: screens before containers,
 * then by unit, px before rem, as Tailwind groups them, then by length:
 * minimums smallest first, so the widest wins, and maximums largest first,
 * so the narrowest wins.
 */
type Position = readonly [query: number, unit: string, length: number];

/** Which of two positions Tailwind sorts later: positive for the first. */
function comparePositions(first: Position, second: Position) {
	if (first[0] !== second[0]) {
		return first[0] - second[0];
	}
	if (first[1] !== second[1]) {
		return first[1] < second[1] ? -1 : 1;
	}
	return first[2] - second[2];
}

/**
 * Where a class's rule falls in Tailwind's CSS, as far as it decides which
 * class wins: a later rule wins, and an important one (!) beats any that
 * isn't. Tailwind sorts rules by their variants' positions as a set,
 * highest first, so md: comes before lg:, lg: before sm:lg:, and sm:lg:
 * before xl:. Rules with the same variants sort by the class itself, as
 * text, so lg:inline comes after lg:block. Checked against Tailwind 4.3's
 * output by compiling these classes.
 */
type Rank = {
	important: boolean;
	/** Its size variants' positions, highest first. */
	positions: readonly Position[];
	token: string;
};

/** Which of two ranks Tailwind's CSS puts later: positive for the first. */
function compareRanks(first: Rank, second: Rank) {
	if (first.important !== second.important) {
		return first.important ? 1 : -1;
	}
	const count = Math.max(first.positions.length, second.positions.length);
	for (let at = 0; at < count; at += 1) {
		const ours = first.positions[at];
		const theirs = second.positions[at];
		if (ours === undefined || theirs === undefined) {
			return ours === undefined ? -1 : 1;
		}
		const order = comparePositions(ours, theirs);
		if (order !== 0) {
			return order;
		}
	}
	if (first.token === second.token) {
		return 0;
	}
	return first.token < second.token ? -1 : 1;
}

/**
 * A class's display and rank at a reading: at the widest screen every
 * minimum size applies, and at the narrowest every maximum. Undefined when
 * it sets no display, or doesn't apply there at rest, like md: at the
 * narrowest, md:max-lg: at either, or hover: anywhere.
 */
function displayRule(token: string, reading: Reading) {
	const variants = classParts(token);
	const utility = variants.pop() ?? "";
	// Important, as lg:inline! or, the older way, lg:!inline.
	const display = utility.replaceAll(/^!|!$/gu, "");
	if (!displayValues.has(display)) {
		return undefined;
	}
	const positions: Position[] = [];
	for (const variant of variants) {
		const size = sizeOf(variant);
		if (size === undefined || size.appliesAbove !== (reading === "wide")) {
			return undefined;
		}
		const length = Number(size.length.replaceAll(/[^\d.]/gu, ""));
		positions.push([
			size.query,
			size.length.replaceAll(/[\d.]/gu, ""),
			size.isMinimum ? length : -length,
		]);
	}
	// Equal positions count once, as md:md: or md:min-[48rem]: sort with
	// md: in Tailwind's CSS.
	const highestFirst = positions
		.toSorted((a, b) => comparePositions(b, a))
		.filter(
			(position, at, all) =>
				at === 0 ||
				comparePositions(position, all[at - 1] ?? position) !== 0,
		);
	const rank: Rank = {
		important: utility !== display,
		positions: highestFirst,
		token,
	};
	return { display, rank };
}

/**
 * The display an element's Tailwind classes give it at a reading, if any:
 * the class Tailwind's CSS puts last among those that apply, whatever
 * order the attribute lists them in.
 */
function displayOf(element: Element, reading: Reading) {
	let best: { display: string; rank: Rank } | undefined;
	for (const token of (attributeOf(element, "class") ?? "").split(/\s+/u)) {
		const rule = displayRule(token, reading);
		if (
			rule !== undefined &&
			(best === undefined || compareRanks(rule.rank, best.rank) > 0)
		) {
			best = rule;
		}
	}
	return best?.display;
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

/** The elements whose old background attribute browsers still draw. */
const backgroundElements = new Set([
	"body",
	"table",
	"tbody",
	"td",
	"tfoot",
	"th",
	"thead",
	"tr",
]);

/**
 * The addresses CSS loads, as lightningcss reads CSS, by the standard's
 * own rules: each url(), and each address an @import or image-set() gives
 * as a string, escapes decoded. What a comment or another string holds
 * loads nothing, and neither does a rule or a declaration browsers drop.
 * A style attribute holds declarations; a <style>, a whole style sheet.
 */
function cssAddresses(
	css: string,
	holds: "declarations" | "style sheet",
): string[] {
	const options = {
		filename: "page.html",
		code: new TextEncoder().encode(css),
		analyzeDependencies: true,
		errorRecovery: true,
	};
	const { dependencies } =
		holds === "style sheet"
			? transform(options)
			: transformStyleAttribute(options);
	return (dependencies ?? []).flatMap((dependency) =>
		dependency.type === "url" || dependency.type === "import"
			? [urlOf(dependency.url)]
			: [],
	);
}

/** Whether a button or an input submits its form: an input of type submit or image, or a button of any type but button and reset. */
function isSubmitter(element: Element) {
	const type = (attributeOf(element, "type") ?? "").toLowerCase();
	return (
		(isHtml(element, "input") && ["image", "submit"].includes(type)) ||
		(isHtml(element, "button") && !["button", "reset"].includes(type))
	);
}

/**
 * The addresses in an element: in its attributes, where srcset lists hold
 * several, a meta tag's content is one only for tags like og:image, and a
 * style holds CSS; and what a <style> loads. An SVG element with both
 * href and xlink:href links only its href, as in browsers. Where a form
 * goes depends on its buttons: see submissionsIn.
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
			if (
				name === "src" ||
				name === "poster" ||
				(name === "data" && isHtml(element, "object")) ||
				(name === "background" &&
					element.namespaceURI === parse5Html.NS.HTML &&
					backgroundElements.has(element.tagName))
			) {
				return [urlOf(value)];
			}
			if (name === "style") {
				return cssAddresses(value, "declarations");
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
		...(element.tagName === "style"
			? cssAddresses(
					element.childNodes
						.filter((child) => defaultTreeAdapter.isTextNode(child))
						.map((child) => child.value)
						.join(""),
					"style sheet",
				)
			: []),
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
 * A page's elements as it's built with scripts off, then on: with scripts
 * off, what a <noscript> holds is elements too.
 */
function readingsOf(html: string) {
	return [false, true].map((scriptingEnabled) =>
		elementsIn(pageAsBuilt(html, scriptingEnabled)),
	);
}

/** A form's method, or a button's formmethod, as browsers read it: get, post or dialog in any letter case, and get for anything else. */
function methodOf(value: string) {
	const method = value.toLowerCase();
	return method === "post" || method === "dialog" ? method : "get";
}

/**
 * The form a button belongs to, among the elements of one reading of a
 * page, as browsers find it: with a form attribute, the first element with
 * that id, if that's a form, and none otherwise; without one, the form
 * around it.
 */
function formOwner(button: Element, elements: readonly Element[]) {
	const named = attributeOf(button, "form");
	if (named !== undefined) {
		const first =
			named === ""
				? undefined
				: elements.find(
						(candidate) => attributeOf(candidate, "id") === named,
					);
		return first !== undefined && isHtml(first, "form") ? first : undefined;
	}
	let node = button.parentNode;
	while (node !== null && defaultTreeAdapter.isElementNode(node)) {
		if (isHtml(node, "form")) {
			return node;
		}
		node = node.parentNode;
	}
	return undefined;
}

/** A way a form can be sent: by the form's method, to its address, with the form's rel. */
type Submission = { form: Element; method: string; action: string };

/**
 * Every way each form in one reading of a page can be sent, as browsers
 * send it: by each button that submits it, whose formmethod and
 * formaction stand in for the form's own, or, with Enter in one of its
 * fields, by the first of those buttons. A form without one sends itself.
 * A button without a form does nothing.
 */
function submissionsIn(elements: readonly Element[]): Submission[] {
	const buttons = elements.filter(isSubmitter);
	return elements
		.filter((element) => isHtml(element, "form"))
		.flatMap((form) => {
			const method = methodOf(attributeOf(form, "method") ?? "");
			const action = attributeOf(form, "action") ?? "";
			const own = buttons.filter(
				(button) => formOwner(button, elements) === form,
			);
			if (own.length === 0) {
				return [{ form, method, action }];
			}
			return own.map((button) => {
				const formmethod = attributeOf(button, "formmethod");
				return {
					form,
					method:
						formmethod === undefined
							? method
							: methodOf(formmethod),
					action: attributeOf(button, "formaction") ?? action,
				};
			});
		});
}

/**
 * The submissions of a page's forms that open a page, as it's built with
 * scripts off and on: not those that only close a dialog.
 */
function pageSubmissions(readings: ReadonlyArray<readonly Element[]>) {
	return readings
		.flatMap(submissionsIn)
		.filter(({ method }) => method !== "dialog");
}

/** Every element of a page, as it's built with scripts off and on. */
function allElements(html: string) {
	return readingsOf(html).flat();
}

/** The address a form or a button names to send it to, whether or not anything sends it there. */
function formAddressesOf(element: Element): string[] {
	let named: string | undefined;
	if (isHtml(element, "form")) {
		named = attributeOf(element, "action");
	} else if (isSubmitter(element)) {
		named = attributeOf(element, "formaction");
	}
	return named === undefined ? [] : [urlOf(named)];
}

/** Every address in a page's elements, and every address its forms are sent to. */
function linkedAddresses(html: string): string[] {
	const readings = readingsOf(html);
	return [
		...readings.flat().flatMap(addressesOf),
		...pageSubmissions(readings).flatMap(({ action }) =>
			urlOf(action) === "" ? [] : [urlOf(action)],
		),
	];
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
 * The names a studio's page must never say: the other studio's, short
 * forms included (src/config/site.ts lists them), and the other waxer's.
 * None on a page both share.
 */
export function otherStudioNames(path: string) {
	const own = waxerAt(path);
	return own === undefined ? [] : namesOtherThan(own);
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
 * Whether following a link opens a page, which runs the language script:
 * not a download, and not a file like /es/consentimiento.pdf. An address
 * without an extension, or ending in .html, is a page.
 */
function opensPage(element: Element, url: URL) {
	const extension = /\.([^./]+)$/u.exec(decodedPath(url.pathname))?.[1];
	// Only an HTML link downloads: WebKit opens an SVG link's page anyway.
	const downloads =
		(isHtml(element, "a") || isHtml(element, "area")) &&
		attributeOf(element, "download") !== undefined;
	return (
		!downloads && (extension === undefined || /^html?$/iu.test(extension))
	);
}

/** The referrer policies, by name, with the older names a <meta> may use. */
const referrerPolicies = new Map([
	["no-referrer", "no-referrer"],
	["no-referrer-when-downgrade", "no-referrer-when-downgrade"],
	["same-origin", "same-origin"],
	["origin", "origin"],
	["strict-origin", "strict-origin"],
	["origin-when-cross-origin", "origin-when-cross-origin"],
	["strict-origin-when-cross-origin", "strict-origin-when-cross-origin"],
	["unsafe-url", "unsafe-url"],
	["never", "no-referrer"],
	["default", "strict-origin-when-cross-origin"],
	["always", "unsafe-url"],
	["origin-when-crossorigin", "origin-when-cross-origin"],
]);

/**
 * Whether a referrer policy sends no address at all, or only the site's
 * origin, even to the same site.
 */
function dropsPath(policy: string | undefined) {
	// Matched exactly, in any letter case: " origin " is no policy at all.
	return ["no-referrer", "origin", "strict-origin"].includes(
		referrerPolicies.get((policy ?? "").toLowerCase()) ?? "",
	);
}

/** A site's host without www., in lower case: www.beautyspaceco.com is beautyspaceco.com. */
function hostOf(url: URL) {
	return withoutRootDot(url.hostname).replace(/^www\./u, "");
}

/** A host name without the dot that can end it, as in beautyspaceco.com., the same name written in full. */
function withoutRootDot(hostname: string) {
	return hostname.toLowerCase().replace(/\.$/u, "");
}

/** This site's host, read as hostOf reads any other. */
const siteHost = hostOf(new URL(siteOrigin));

/**
 * Whether a URL leads to this site by another of its addresses: www.,
 * http://, the host written in full with its final dot, or the site's
 * Netlify address or a deploy's, like
 * deploy-preview-1--beautyspaceco.netlify.app.
 */
function isOtherAddress(url: URL) {
	const host = withoutRootDot(url.hostname);
	return (
		url.origin !== siteOrigin &&
		(hostOf(url) === siteHost ||
			host === netlifyHost ||
			host.endsWith(`--${netlifyHost}`))
	);
}

/** Whether a link leaves out the address of the page it's on, as rel="noreferrer" does. */
function dropsReferrer(element: Element) {
	return (
		(attributeOf(element, "rel") ?? "")
			.toLowerCase()
			.split(/[\t\n\f\r ]+/u)
			.includes("noreferrer") ||
		dropsPath(attributeOf(element, "referrerpolicy"))
	);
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
	const readings = readingsOf(html);
	const elements = readings.flat();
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
	// The language script tells where a visit came from by its referrer: a
	// visit from a page of the site in the other language is the visitor's
	// choice, and one with no referrer comes from outside, where a saved
	// choice applies. So every link to a page of the site must send the
	// address of the page it's on, or the script takes the visit for a
	// choice, or for one from outside, in either language. Only language
	// links may lead to the other language: LanguageLink's, which carry its
	// data-language-link marker and the destination's hreflang; hreflang
	// alone could just describe a link. Only a page runs the script: a
	// download, a file like a PDF under /es, or a jump within this page is
	// no visit at all.
	const crossings = new Set<string>();
	const silent = new Set<string>();
	const aliases = new Set<string>();
	const aliasedFiles = new Set<string>();
	const embeds = new Set<string>();
	// An iframe's srcdoc is a page of its own, with this page's address as
	// its base and its referrer, written inside an attribute, where these
	// checks don't read its links, frames or addresses. A frame's data:
	// address, of any type, holds what it shows the same way, and a
	// javascript: one has a script write it.
	let hasSrcdoc = false;
	const inlineFrames = new Set<string>();
	const scriptAddresses = new Set<string>();
	/**
	 * Notes what's wrong with a visit, if anything: to an address a link
	 * opens, which sends the page's address as the link's rel and
	 * referrerpolicy allow, or to one a form is sent to, as its rel allows.
	 */
	const visit = (href: string, opener: Element) => {
		// Against the page's own address: #services stays on this page, and
		// an empty href is this page itself.
		const url = isPathRelative(href)
			? null
			: URL.parse(href, siteUrl(page.path));
		if (url === null) {
			return;
		}
		// A javascript: address runs a script, which can go anywhere.
		if (/^javascript:$/u.test(url.protocol)) {
			scriptAddresses.add(url.href);
			return;
		}
		// Another address of this site, like www. or http://, answers with
		// a redirect, and a redirect from one site to another drops the
		// path from the referrer.
		if (isOtherAddress(url)) {
			aliases.add(url.href);
			return;
		}
		// A link's jump within this page opens no page, unless it opens a
		// window. No page is ever in a frame, as netlify.toml's
		// X-Frame-Options says, so _parent and _top are this page too. A
		// form sent to #services opens the page again, with its query.
		const target = (attributeOf(opener, "target") ?? "").toLowerCase();
		const staysHere =
			!isHtml(opener, "form") &&
			href.startsWith("#") &&
			["", "_self", "_parent", "_top"].includes(target);
		if (url.origin !== siteOrigin || staysHere || !opensPage(opener, url)) {
			return;
		}
		if (dropsReferrer(opener)) {
			silent.add(url.pathname);
		}
		// Only LanguageLink's links, which are <a> elements, cross: never a
		// form, an <area> or an SVG drawing's link, whatever they carry.
		const language = languageOfPath(url.pathname);
		const isLanguageLink =
			isHtml(opener, "a") &&
			attributeOf(opener, "hreflang") === language &&
			attributeOf(opener, "data-language-link") !== undefined;
		if (language !== page.language && !isLanguageLink) {
			crossings.add(url.pathname);
		}
	};
	for (const element of elements) {
		hasSrcdoc ||=
			isHtml(element, "iframe") &&
			attributeOf(element, "srcdoc") !== undefined;
		// A page of the site in a frame runs the language script there,
		// with this page as its referrer.
		// What a frame loads: an iframe with srcdoc shows that instead of
		// its src, and an empty src is a blank page.
		let framed: string | undefined;
		if (isHtml(element, "object")) {
			framed = attributeOf(element, "data");
		} else if (
			["embed", "frame", "iframe"].some((tag) => isHtml(element, tag)) &&
			!(
				isHtml(element, "iframe") &&
				attributeOf(element, "srcdoc") !== undefined
			)
		) {
			framed = attributeOf(element, "src");
		}
		const frame =
			framed === undefined ||
			urlOf(framed) === "" ||
			isPathRelative(urlOf(framed))
				? null
				: URL.parse(urlOf(framed), siteUrl(page.path));
		if (frame?.origin === siteOrigin && opensPage(element, frame)) {
			embeds.add(frame.pathname);
		}
		if (frame !== null && /^(?:data|javascript):$/u.test(frame.protocol)) {
			inlineFrames.add(frame.protocol);
		}
		// An SVG drawing's links too, href or xlink:href alike.
		const isLink =
			isHtml(element, "a") ||
			isHtml(element, "area") ||
			(element.namespaceURI === parse5Html.NS.SVG &&
				element.tagName === "a");
		const written = isLink ? attributeOf(element, "href") : undefined;
		const href = urlOf(written ?? "");
		// A file, a frame or a link preview's image on another address of
		// this site can come from another deploy, and the build never looks
		// for it among the files it writes. What a link opens is a visit,
		// which visit() reads.
		for (const address of addressesOf(element)) {
			const resource = isPathRelative(address)
				? null
				: URL.parse(address, siteUrl(page.path));
			if (
				resource !== null &&
				isOtherAddress(resource) &&
				!(written !== undefined && address === href)
			) {
				aliasedFiles.add(resource.href);
			}
		}
		if (written !== undefined) {
			visit(href, element);
		}
	}
	// A form opens a page too, each way it can be sent: at a button's
	// formaction, or the form's action, or this page, with neither.
	for (const { form, action } of pageSubmissions(readings)) {
		visit(urlOf(action), form);
	}
	for (const path of crossings) {
		problems.push(
			`links ${path}, in the other language, without being a language link`,
		);
	}
	for (const path of silent) {
		problems.push(
			`links ${path} without sending its own address, which the language script reads to tell where a visit came from`,
		);
	}
	for (const address of aliases) {
		problems.push(
			`links ${address}, another address of this site, where the visit arrives without this page's address: link the path itself`,
		);
	}
	for (const address of aliasedFiles) {
		problems.push(
			`uses ${address}, another address of this site, which can serve another deploy's file without the build checking it: use the path, or this site's own address`,
		);
	}
	for (const path of embeds) {
		problems.push(
			`embeds ${path}, a page of this site, where the language script would run inside the frame`,
		);
	}
	if (hasSrcdoc) {
		problems.push(
			"has an iframe with srcdoc, whose links and frames the build doesn't check: put that content on the page itself",
		);
	}
	if (scriptAddresses.size > 0) {
		problems.push(
			"links a javascript: address, which runs a script the build doesn't check: link the page itself",
		);
	}
	// A meta refresh reloads the page, or sends the visitor on, by itself.
	if (
		elements.some(
			(element) =>
				isHtml(element, "meta") &&
				attributeOf(element, "http-equiv")?.toLowerCase() === "refresh",
		)
	) {
		problems.push(
			"has a meta refresh, which moves the visitor without a link they chose: link the page instead",
		);
	}
	for (const scheme of inlineFrames) {
		problems.push(
			`has a frame with a ${scheme} address, whose content the build doesn't check: put that content on the page itself`,
		);
	}
	// The page's own policy, as browsers read it with scripts on: each
	// <meta name="referrer"> whose content is exactly one policy they know,
	// in any letter case, takes effect where it's parsed. The language
	// script runs partway through the head, and links are followed after,
	// so no policy that takes effect anywhere may drop the address. One
	// browsers ignore, like " same-origin " with spaces, an empty one or a
	// list, changes nothing, so it's a mistake too.
	let dropsAddress = false;
	for (const element of elementsIn(scriptsOn)) {
		if (
			isHtml(element, "meta") &&
			attributeOf(element, "name")?.toLowerCase() === "referrer"
		) {
			const content = attributeOf(element, "content") ?? "";
			if (!referrerPolicies.has(content.toLowerCase())) {
				problems.push(
					`has a <meta name="referrer"> that browsers ignore: "${content}"`,
				);
			}
			dropsAddress ||= dropsPath(content);
		}
	}
	if (dropsAddress) {
		problems.push(
			"has a referrer policy that drops the page's address, so the language script can't save a choice",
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
		// What a link preview shows: words in each, and the large card,
		// which fits the 1200 by 630 image.
		for (const [attribute, value] of [
			["property", "og:title"],
			["property", "og:description"],
			["property", "og:image:alt"],
			["name", "twitter:image:alt"],
		] as const) {
			if (single(attribute, value).trim() === "") {
				problems.push(`has an empty ${value}`);
			}
		}
		if (single("name", "twitter:card") !== "summary_large_image") {
			problems.push('needs twitter:card "summary_large_image"');
		}
		const image = single("property", "og:image");
		if (!image.startsWith(`${siteOrigin}/`)) {
			problems.push(`og:image isn't on ${siteOrigin}`);
		} else if (
			!/\.(?:avif|gif|jpe?g|png|webp)$/iu.test(
				decodedPath(URL.parse(image)?.pathname ?? ""),
			)
		) {
			problems.push(`og:image ${image} isn't an image file`);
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
		// Her links as browsers read them, any address a form names, and
		// addresses written out.
		const found = [
			...allElements(html)
				.flatMap((element) =>
					addressesOf(element).concat(formAddressesOf(element)),
				)
				.map((address) => URL.parse(address, `${siteOrigin}/`)),
			...said.flatMap((text) => addressesIn(text)),
		].filter((url) => url !== null);
		for (const other of waxerKeys.filter((key) => key !== waxer)) {
			const { name, booking, profiles } = waxers[other];
			// Her studio once, by its full name or, failing that, a short one.
			const studioSaid = namesOfStudio(other).find(says);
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
