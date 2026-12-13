import { defaultTreeAdapter, parseFragment } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";
import { expect, test } from "vitest";

import { waxerAt } from "../config/waxers.ts";
import { otherLanguage, pathIn } from "../locales/alternates.ts";
import {
	everythingSaid,
	isBlock,
	isItem,
	namePattern,
	otherStudioNames,
	withoutAccents,
} from "../prerender/html.ts";
import type { Reading } from "../prerender/html.ts";
import { htmlPages } from "../routes/htmlPages.ts";
import {
	announced,
	namesIn,
	reversedNodes,
	reversedSentences,
} from "./billing.mts";
import { languageLinks, renderApp } from "./renderApp.mts";

type ParentNode = DefaultTreeAdapterTypes.ParentNode;

const studioPages = htmlPages.filter(({ path }) => waxerAt(path) !== undefined);
const sharedPages = htmlPages.filter(({ path }) => waxerAt(path) === undefined);

/** Somewhere on a page, and what it says there. */
type Place = { where: string; said: string; isPiece: boolean };

// A class like md:block makes a block only at some sizes, so the page is
// read twice, at the narrowest and the widest screen, as the build's check
// reads it: a sentence a wide screen breaks runs on at the narrow one, and
// must read right there too. The browser test (a11y/billing.spec.mts)
// reads the lines each project's screen really shows.

/** The attributes that hold copy, shown or announced, rather than addresses or styling. */
const copyAttributes = new Set([
	"alt",
	"aria-description",
	"aria-label",
	"content",
	"placeholder",
	"title",
	"value",
]);

/** Text as a browser draws it: each run of spaces, tabs and line breaks in the source is one space. */
function asDrawn(said: string) {
	return said.replaceAll(/[\t\n\f\r ]+/gu, " ");
}

/**
 * Every place on a page that names both studios, read from the page as a
 * browser builds it (parse5) and draws it, with what it says there:
 * - each element by all the text inside it, read together the way a
 *   screen reader would, with an image's alt text and an aria-label in
 *   their place;
 * - each element, separately, by each copy attribute's values in and under
 *   it, like its links' labels, in order (addresses aren't copy);
 * - each piece of text or attribute value on its own.
 * Each list and card is an element, so each is checked on its own: a list
 * in the right order can't hide a reversed one after it, and a name split
 * by markup, like Cherry <strong class="x">Glow</strong> Studio, counts.
 * A line ends only where a <br> or a block, like a paragraph, ends one,
 * and a flex or grid item's words never run into the next item's.
 */
function placesNamingBoth(html: string, reading: Reading) {
	const places: Place[] = [];
	const keep = (where: string, said: string, isPiece: boolean) => {
		if (new Set(namesIn(said)).size > 1) {
			places.push({ where, said, isPiece });
		}
	};
	const read = (node: ParentNode, where: string) => {
		let text = "";
		// What a screen reader reads of the content, which leaves out what
		// is aria-hidden, like a decorative icon's own title.
		let spoken = "";
		// Each attribute's values in page order. One element's label and
		// its description, say, are separate copy, whichever comes first.
		const values = new Map<string, string[]>();
		const add = (name: string, more: string[]) => {
			values.set(name, [...(values.get(name) ?? []), ...more]);
		};
		const attrs = defaultTreeAdapter.isElementNode(node) ? node.attrs : [];
		for (const { name, value } of attrs) {
			if (copyAttributes.has(name)) {
				const said = asDrawn(value);
				keep(`an attribute of ${where}`, said, true);
				add(name, [said]);
				// An image's alt text is a line of its own, like the image;
				// a label is read where it is.
				if (name === "alt") {
					text += `\n${said}\n`;
				} else if (name === "aria-label") {
					text += ` ${said} `;
				}
			}
		}
		const named = text !== "";
		for (const child of node.childNodes) {
			if (defaultTreeAdapter.isTextNode(child)) {
				const said = asDrawn(child.value);
				keep("text", said, true);
				text += said;
				spoken += said;
			} else if (defaultTreeAdapter.isElementNode(child)) {
				const inner = read(child, `<${child.tagName}>`);
				if (
					!child.attrs.some(
						({ name, value }) =>
							name === "aria-hidden" && value === "true",
					)
				) {
					spoken += ` ${inner.spoken} `;
				}
				// A line break, or a block like a paragraph, a list item or
				// a span with Tailwind's block class, ends a line; inline
				// text like a link runs on. A flex or grid item is a box of
				// its own, so a space sets it apart.
				const endsLine = isBlock(child, reading);
				const apart = isItem(child, reading) ? " " : "";
				text += `${endsLine ? "\n" : apart}${inner.text}${endsLine || child.tagName === "br" ? "\n" : apart}`;
				for (const [name, more] of inner.values) {
					add(name, more);
				}
			}
		}
		// An element with no other name, like a link holding only an icon,
		// is named by its title, as a screen reader announces it.
		const title = attrs.find(({ name }) => name === "title")?.value;
		if (!named && title !== undefined && spoken.trim() === "") {
			text += ` ${asDrawn(title)} `;
			spoken = asDrawn(title);
		}
		keep(where, text, false);
		// Each value is a line of its own: one ending in a period doesn't
		// run into the next.
		for (const [name, said] of values) {
			keep(`the ${name} attributes in ${where}`, said.join("\n"), false);
		}
		return { text, spoken: named ? text : spoken, values };
	};
	read(parseFragment(html), "the page");
	return places;
}

/**
 * The places that don't name Bare Skin Co first. Each sentence that names
 * both studios names Bare Skin Co first, and so does each element, like a
 * list or a card, which may name them again, as a card's label and its
 * text do. Sentences are found line by line, the way the page's language
 * reads them (Intl.Segmenter), so a closing quote or a line break counts.
 */
function misordered(html: string, language = "en") {
	const places = new Map<string, Place>();
	for (const reading of ["narrow", "wide"] as const) {
		for (const place of placesNamingBoth(html, reading)) {
			// A place that reads the same at both sizes counts once.
			places.set(`${place.where}\n${place.said}`, place);
		}
	}
	return [...places.values()].filter(
		({ said, isPiece }) =>
			reversedSentences(said, language).length > 0 ||
			(!isPiece && namesIn(said)[0] !== "Bare Skin Co"),
	);
}

// Her page is hers alone, down to the closed menus and the head: the
// page's HTML is written ahead of time, and all of it is public.
test.each(studioPages)(
	"$path never names the other studio or waxer",
	({ path }) => {
		const html = renderApp(path);
		// What every place on the page says, read as the build's check
		// reads it: a name split by a tag included, accents aside.
		const fragment = parseFragment(html);
		const said = [
			html,
			...everythingSaid(fragment, "narrow"),
			...everythingSaid(fragment, "wide"),
		];
		for (const name of otherStudioNames(path)) {
			for (const text of said) {
				expect(withoutAccents(text)).not.toMatch(namePattern(name));
			}
		}
	},
);

// Wherever both studios appear, Bare Skin Co comes first: in every list,
// card and sentence.
test.each(sharedPages)(
	"$path names both studios, Bare Skin Co first each time",
	({ path, language }) => {
		const html = renderApp(path);
		expect(placesNamingBoth(html, "wide").length).toBeGreaterThan(1);
		expect(misordered(html, language)).toEqual([]);
	},
);

/** A paragraph of three spans, the middle one with these classes. */
function threeSpans(display: string) {
	return `<p><span>Waxing: Bare Skin Co.</span> <span class="${display}">Brows: Cherry Glow Studio</span> <span>Bare Skin Co and Cherry Glow Studio, one suite</span></p>`;
}

test("a list in the right order can't hide a reversed one", () => {
	const inOrder = "<ul><li>Bare Skin Co</li><li>Cherry Glow Studio</li></ul>";
	const reversed =
		"<ul><li>Cherry Glow Studio</li><li>Bare Skin Co</li></ul>";
	expect(misordered(`<div>${inOrder}${inOrder}</div>`)).toEqual([]);
	expect(
		misordered(`<div>${inOrder}${reversed}</div>`).map(
			({ where }) => where,
		),
	).toEqual(["<ul>"]);
	expect(
		misordered("<p>Cherry Glow Studio and Bare Skin Co</p>"),
	).not.toEqual([]);
	// An image's alt text counts where the image is.
	expect(
		misordered(
			'<ul><li><img alt="Cherry Glow Studio"></li><li>Bare Skin Co</li></ul>',
		).map(({ where }) => where),
	).toContain("<ul>");
	// Each sentence on its own: two in the right order are fine, and a
	// reversed one is caught, even with a tag inside a name.
	expect(
		misordered(
			"<p>Bare Skin Co and Cherry Glow Studio share a space. Bare Skin Co and Cherry Glow Studio book online.</p>",
		),
	).toEqual([]);
	expect(
		misordered(
			"<p>Bare Skin Co and Cherry Glow Studio share a space. <strong>Cherry</strong> Glow Studio and Bare Skin Co book online.</p>",
		).map(({ where }) => where),
	).toContain("<p>");
	// After a closing quote, and on a new line with links in it, a reversed
	// sentence is still its own.
	expect(
		misordered(
			'<p>"Bare Skin Co and Cherry Glow Studio share a space." Cherry Glow Studio and Bare Skin Co book online.</p>',
		).map(({ where }) => where),
	).toContain("<p>");
	expect(
		misordered(
			'<p>Bare Skin Co and Cherry Glow Studio share a space<br>Book with <a href="/x">Cherry Glow Studio</a> or <a href="/y">Bare Skin Co</a></p>',
		).map(({ where }) => where),
	).toContain("<p>");
	// A line break in the source is only a space, as a browser draws it,
	// so it doesn't split a sentence.
	expect(
		misordered(
			'<p>Bare Skin Co and Cherry Glow Studio share a space. Book with <a href="/x">Cherry Glow Studio</a>\n\t\tor <a href="/y">Bare Skin Co</a>.</p>',
		).map(({ where }) => where),
	).toContain("<p>");
	// One element's label and description are separate copy, so which one
	// the source writes first doesn't matter.
	for (const attributes of [
		'aria-description="Cherry Glow Studio books online" aria-label="Book with Bare Skin Co or Cherry Glow Studio"',
		'aria-label="Book with Bare Skin Co or Cherry Glow Studio" aria-description="Cherry Glow Studio books online"',
	]) {
		expect(
			misordered(`<p><a href="/x" ${attributes}>Book</a></p>`),
		).toEqual([]);
	}
	// Separate values, like images' alt texts side by side, aren't one
	// sentence, even when one ends in a period.
	expect(
		misordered(
			'<div><img alt="Giselle waxing at Bare Skin Co."><img alt="Estefania shaping brows at Cherry Glow Studio"><img alt="The suite Bare Skin Co and Cherry Glow Studio share"></div>',
		),
	).toEqual([]);
	expect(
		misordered(
			'<div><a href="/a" title="Waxing by Bare Skin Co. Brows by Cherry Glow Studio">1</a><a href="/b" title="Bare Skin Co &amp; Cherry Glow Studio">2</a></div>',
		),
	).toEqual([]);
	// Lines as browsers draw them: a span Tailwind makes a block, at every
	// size or some, is a line of its own, so the lines around it aren't one
	// long sentence.
	expect(misordered(threeSpans("block"))).toEqual([]);
	// A line only a wide screen breaks runs on at a narrow one, where these
	// read as one sentence that names Cherry Glow Studio first.
	expect(misordered(threeSpans("@xl:block"))).not.toEqual([]);
	// A reversed sentence a phone shows, split only on a wider screen.
	expect(
		misordered(
			'<p>Bare Skin Co and Cherry Glow Studio share a space. <span class="md:block">Cherry</span> <span class="md:block">Glow and Bare Skin Co offer brows.</span></p>',
		),
	).not.toEqual([]);
	// A link holding only an icon is announced by its title, so a list
	// that names Cherry Glow Studio first that way is caught.
	expect(
		misordered(
			'<ul><li><a href="/a" title="Cherry Glow Studio"><svg></svg></a></li><li><a href="/b" aria-label="Bare Skin Co"><svg></svg></a></li></ul>',
		).map(({ where }) => where),
	).toContain("<ul>");
	// A decorative icon's own title isn't the link's name: the link's
	// title is.
	expect(
		misordered(
			'<ul><li><a href="/a" title="Cherry Glow Studio"><svg aria-hidden="true"><title>Calendar</title></svg></a></li><li><a href="/b" aria-label="Bare Skin Co"><svg aria-hidden="true"></svg></a></li></ul>',
		).map(({ where }) => where),
	).toContain("<ul>");
	// Names in capitals count, and only whole names do.
	expect(
		misordered("<p>CHERRY GLOW STUDIO AND BARE SKIN CO SHARE A SUITE.</p>"),
	).not.toEqual([]);
	expect(
		misordered(
			"<p>Brows at Cherry Glow Studio, for bare skin comfort.</p>",
		),
	).toEqual([]);
	// Addresses aren't copy.
	expect(
		misordered(
			'<ul><li><a href="https://example.com/CherryGlowStudio">Instagram</a></li><li><a href="https://example.com/BareSkinCo">Instagram</a></li></ul>',
		),
	).toEqual([]);
	// A list's labels, read in order, are still checked.
	expect(
		misordered(
			'<ul><li><a href="/a" title="Cherry Glow Studio">1</a></li><li><a href="/b" title="Bare Skin Co">2</a></li></ul>',
		).map(({ where }) => where),
	).toContain("the title attributes in <ul>");
	// A name split by markup still counts, attributes and all.
	expect(
		misordered(
			'<ul><li>Cherry <strong class="name">Glow</strong> Studio</li><li>Bare Skin Co</li></ul>',
		).map(({ where }) => where),
	).toContain("<ul>");
	// Names match as the build's check matches them: a short form names its
	// studio, and a final "Co" running on into a word, as in co-owner,
	// doesn't name one.
	expect(namesIn("Cherry Glow Studio, then Cherry Glow")).toEqual([
		"Cherry Glow Studio",
		"Cherry Glow Studio",
	]);
	// As a paragraph and a heading read, a line apart, with any hyphen.
	expect(namesIn("Show off your bare skin\nCo-owner Estefania")).toEqual([]);
	expect(namesIn("Show off your bare skin\nCo\u2011owner Estefania")).toEqual(
		[],
	);
	// Branded wording keeps the name, so the order still counts.
	expect(
		namesIn("Cherry Glow Studio and Bare Skin Co-approved aftercare"),
	).toEqual(["Cherry Glow Studio", "Bare Skin Co"]);
	expect(
		misordered(
			"<p>Cherry Glow Studio and Bare Skin Co-approved aftercare.</p>",
		),
	).not.toEqual([]);
	expect(
		misordered(
			"<p>Cherry Glow y Bare Skin Co comparten este espacio.</p>",
			"es",
		),
	).not.toEqual([]);
	expect(
		misordered(
			"<p>Bare Skin Co y Cherry Glow comparten este espacio.</p>",
			"es",
		),
	).toEqual([]);
	// Flex and grid items are boxes of their own, so their words don't run
	// together, though JSX on separate lines writes them with no space
	// between, as here.
	for (const container of ["flex gap-2", "md:grid grid-cols-4"]) {
		expect(
			misordered(
				`<div class="${container}"><span>Book with</span><span>Cherry Glow Studio</span><span>or</span><span>Bare Skin Co</span></div>`,
			).map(({ where }) => where),
		).toContain("<div>");
	}
});

/** The Meet our waxers list in an accessibility outline, with the studios in this order. */
function waxerList(first: string, second: string) {
	return [
		"- main:",
		"  - list:",
		"    - listitem:",
		`      - link "${first}":`,
		"    - listitem:",
		`      - link "${second}":`,
	];
}

// The browser test reads a page's accessibility tree, as Playwright writes
// it: a node a line, what it holds indented below it, links' addresses
// included.
test("in an accessibility outline, each list and group names Bare Skin Co first", () => {
	const bookCard = [
		"- banner:",
		"  - list:",
		"    - listitem:",
		'      - link "Book with Bare Skin Co":',
		"        - /url: https://thebareskinco.square.site/",
		"    - listitem:",
		'      - link "Book with Cherry Glow Studio":',
		"        - /url: https://cherry-glow-studio.square.site/",
	];
	expect(
		reversedNodes(
			[
				...bookCard,
				...waxerList("Bare Skin Co", "Cherry Glow Studio"),
			].join("\n"),
		),
	).toEqual([]);
	expect(
		reversedNodes(
			[
				...bookCard,
				...waxerList("Cherry Glow Studio", "Bare Skin Co"),
			].join("\n"),
		),
	).toEqual(["- main:", "- list:"]);
});

// A link's address isn't announced, even one that spells a studio's name.
test("in an accessibility outline, addresses aren't names", () => {
	const outline = [
		"- list:",
		"  - listitem:",
		'    - link "Instagram":',
		"      - /url: https://www.instagram.com/cherryglowstudio",
		"  - listitem:",
		'    - link "Bare Skin Co":',
		"  - listitem:",
		'    - link "Cherry Glow Studio":',
	].join("\n");
	expect(announced(outline)).not.toContain("/url:");
	expect(reversedNodes(outline)).toEqual([]);
});

// The header, the mobile menu and the footer each link to this page in the
// other language.
test.each(htmlPages)(
	"$path links three times to itself in the other language",
	({ path, language }) => {
		const other = otherLanguage[language];
		expect(languageLinks(renderApp(path))).toEqual(
			Array.from({ length: 3 }, () => ({
				href: pathIn(other, path),
				language: other,
			})),
		);
	},
);
