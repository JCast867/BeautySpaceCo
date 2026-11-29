import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { Home } from "../pages/Home.tsx";

/** The inside of the home page's Meet our waxers section. */
function meetSection(html: string) {
	return (
		/<section aria-labelledby="meet-heading"[^>]*>(.*?)<\/section>/su.exec(
			html,
		)?.[1] ?? ""
	);
}

/**
 * Where each link leads, and the name a screen reader announces for it:
 * its text, leaving out anything hidden from screen readers. The text has
 * to be the whole name, in the order it shows (WCAG 2.5.3 Label in Name),
 * so speech users can say what they see.
 */
function links(html: string) {
	return Array.from(
		html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gsu),
		([, attributes = "", inner = ""]) => ({
			href: /\bhref="([^"]*)"/u.exec(attributes)?.[1],
			hasLabel: /\baria-label=/u.test(attributes),
			name: inner
				.replaceAll(
					/<(span|svg)\b[^>]*aria-hidden="true".*?<\/\1>/gsu,
					"",
				)
				.replaceAll(/<[^>]*>/gu, " ")
				.replaceAll(/\s+/gu, " ")
				.trim(),
		}),
	);
}

test.each([
	{
		path: "/",
		heading: "Meet our waxers",
		links: [
			{ href: "/bare-skin", name: "Bare Skin Co Meet Giselle" },
			{ href: "/cherry-glow", name: "Cherry Glow Studio Meet Estefania" },
		],
	},
	{
		path: "/es",
		heading: "Conoce a nuestras esteticistas",
		links: [
			{ href: "/es/bare-skin", name: "Bare Skin Co Conoce a Giselle" },
			{
				href: "/es/cherry-glow",
				name: "Cherry Glow Studio Conoce a Estefania",
			},
		],
	},
])(
	"home page at $path introduces both waxers, each linking to her own page in its language",
	({ path, heading, links: expected }) => {
		const section = meetSection(
			renderToStaticMarkup(
				createElement(
					MemoryRouter,
					{ initialEntries: [path] },
					createElement(Home),
				),
			),
		);
		expect(section).toMatch(
			new RegExp(`<h2 id="meet-heading"[^>]*>${heading}</h2>`, "u"),
		);
		// Bare Skin Co first, the order the site uses everywhere, and each
		// link named by exactly what it shows.
		expect(links(section)).toEqual(
			expected.map((link) => ({ ...link, hasLabel: false })),
		);
	},
);
