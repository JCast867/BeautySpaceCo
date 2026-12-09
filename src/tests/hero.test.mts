import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { bookingLinks } from "../config/site.ts";
import { Home } from "../pages/Home.tsx";

/** The page's first <details> element, the hero's Book card, as markup. */
function chooserIn(html: string) {
	return /<details\b[^>]*>(.*?)<\/details>/su.exec(html)?.[0] ?? "";
}

test.each([
	{
		path: "/",
		first: "Smooth skin.",
		second: "Good energy.",
		booking: "Book now",
		studioLabels: [
			"Book with Bare Skin Co",
			"Book with Cherry Glow Studio",
		],
	},
	{
		path: "/es",
		first: "Piel suave.",
		second: "Buena energía.",
		booking: "Reservar cita",
		studioLabels: [
			"Reservar con Bare Skin Co",
			"Reservar con Cherry Glow Studio",
		],
	},
])(
	"homepage at $path displays translated hero copy and a card to book with either studio",
	({ path, first, second, booking, studioLabels }) => {
		const html = renderToStaticMarkup(
			createElement(
				MemoryRouter,
				{ initialEntries: [path] },
				createElement(Home),
			),
		);
		expect(html).toContain(`>${first}</span>`);
		expect(html).toContain(`>${second}</span>`);

		// The call to action opens a card naming both studios, Bare Skin Co
		// first. It's the browser's own disclosure, closed until opened.
		const chooser = chooserIn(html);
		expect(chooser).toMatch(
			new RegExp(
				`<summary\\b[^>]*>${booking}<span aria-hidden="true"`,
				"u",
			),
		);
		expect(chooser).not.toMatch(/^<details[^>]*\sopen(?:=""|[\s>])/u);
		expect(
			Array.from(
				chooser.matchAll(/<a href="([^"]+)" aria-label="([^"]+)"/gu),
				([, href, label]) => ({ href, label }),
			),
		).toEqual([
			{ href: bookingLinks.bareSkinCo, label: studioLabels[0] },
			{ href: bookingLinks.cherryGlowStudio, label: studioLabels[1] },
		]);
	},
);
