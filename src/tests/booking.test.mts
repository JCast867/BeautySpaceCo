import { expect, test } from "vitest";

import { bookingLinks } from "../config/site.ts";
import { waxers } from "../config/waxers.ts";
import { renderApp } from "./renderApp.mts";

test("each studio books on her own Square site", () => {
	expect(bookingLinks).toEqual({
		bareSkinCo: "https://thebareskinco.square.site/",
		cherryGlowStudio: "https://cherry-glow-studio.square.site/",
	});
	expect(waxers.bareSkinCo.booking).toBe(bookingLinks.bareSkinCo);
	expect(waxers.cherryGlowStudio.booking).toBe(bookingLinks.cherryGlowStudio);
});

/** Each Book card on a page: whether it starts open, its label, and where its links go. */
function bookCards(html: string) {
	return Array.from(
		html.matchAll(/<details\b([^>]*)>(.*?)<\/details>/gsu),
		([, attributes = "", inside = ""]) => ({
			open: /\sopen(?:=|\s|$)/u.test(attributes),
			label: (
				/<summary\b[^>]*>(.*?)<\/summary>/su.exec(inside)?.[1] ?? ""
			)
				.replaceAll(/<span aria-hidden="true".*?<\/span>/gsu, "")
				.replaceAll(/<[^>]*>/gu, ""),
			links: Array.from(
				inside.matchAll(/<a href="([^"]+)"/gu),
				([, href]) => href,
			),
		}),
	);
}

// The old placeholder sent every Book button to google.com. The studio's
// directions link to Google Maps is a different address, and stays.
const placeholder = 'href="https://google.com"';

test.each([
	{ path: "/", labels: ["BookBook now", "Book now"] },
	{ path: "/es", labels: ["ReservarReservar cita", "Reservar cita"] },
	{ path: "/missing", labels: ["BookBook now", "Book now"] },
	{ path: "/es/perdida", labels: ["ReservarReservar cita", "Reservar cita"] },
])(
	"on $path, each Book button opens a card with both studios, Bare Skin Co first",
	({ path, labels }) => {
		const html = renderApp(path);
		expect(bookCards(html)).toEqual(
			labels.map((label) => ({
				open: false,
				label,
				links: [bookingLinks.bareSkinCo, bookingLinks.cherryGlowStudio],
			})),
		);
		expect(html).not.toContain(placeholder);
	},
);

test.each([
	{ path: "/bare-skin", waxer: "bareSkinCo" },
	{ path: "/es/bare-skin", waxer: "bareSkinCo" },
	{ path: "/cherry-glow", waxer: "cherryGlowStudio" },
	{ path: "/es/cherry-glow", waxer: "cherryGlowStudio" },
] as const)(
	"on $path, Book goes straight to her own site",
	({ path, waxer }) => {
		const html = renderApp(path);
		expect(bookCards(html)).toEqual([]);
		const squareLinks = Array.from(
			html.matchAll(/href="(https:\/\/[a-z-]+\.square\.site\/)"/gu),
			([, href]) => href,
		);
		// The header's pill and the page's own button.
		expect(squareLinks).toEqual([
			waxers[waxer].booking,
			waxers[waxer].booking,
		]);
		expect(html).not.toContain(placeholder);
	},
);
