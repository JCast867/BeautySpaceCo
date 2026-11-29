import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { Footer } from "../components/Footer.tsx";
import { bookingLink } from "../config/site.ts";
import { waxers } from "../config/waxers.ts";

function render(path: string) {
	return renderToStaticMarkup(
		createElement(
			MemoryRouter,
			{ initialEntries: [path] },
			createElement(Footer),
		),
	);
}

test.each([
	{
		path: "/",
		home: "/",
		details: [
			"Serving East &amp; West Dundee",
			"Waxing + brows",
			"Se habla español",
		],
		instagram: "Follow us on Instagram",
	},
	{
		path: "/es",
		home: "/es",
		details: [
			"Atendemos East y West Dundee",
			"Depilación + cejas",
			"Se habla español",
		],
		instagram: "Síguenos en Instagram",
	},
])(
	"footer at $path translates its details and social labels and leads home",
	({ path, home, details, instagram }) => {
		const html = render(path);
		expect(html).toMatch(/^<footer\b/u);
		// The site's name leads back to the home page in the same language.
		expect(html).toMatch(
			new RegExp(
				`<a\\b[^>]*href="${home}"[^>]*>Beauty Space Co</a>`,
				"u",
			),
		);

		// Separators are hidden from screen readers, so each detail reads alone.
		const text = Array.from(
			html.matchAll(
				/<li\b[^>]*>(?:<span aria-hidden="true"[^>]*>\/<\/span>)?([^<]*)<\/li>/gu,
			),
			([, detail]) => detail,
		);
		expect(text).toEqual(details);
		expect(html).toContain('<li lang="es">');
		expect(html).toContain(`aria-label="${instagram}"`);

		// Every page has its own booking button, so the footer doesn't.
		expect(html).not.toContain(`href="${bookingLink}"`);
		expect(html).toContain(
			`>© ${String(new Date().getFullYear())} Beauty Space Co</p>`,
		);
	},
);

test.each([
	{
		path: "/bare-skin",
		waxer: "bareSkinCo",
		other: "cherryGlowStudio",
		labels: ["Bare Skin Co on Instagram", "Bare Skin Co on TikTok"],
	},
	{
		path: "/es/cherry-glow",
		waxer: "cherryGlowStudio",
		other: "bareSkinCo",
		labels: [
			"Cherry Glow Studio en Instagram",
			"Cherry Glow Studio en TikTok",
		],
	},
] as const)(
	"footer on $path links straight to her own profiles and leaves out the other studio",
	({ path, waxer, other, labels }) => {
		const html = render(path);
		const profiles = Array.from(
			html.matchAll(
				/<a href="([^"]+)" target="_blank" rel="noreferrer" aria-label="([^"]+)"/gu,
			),
			([, href, label]) => ({ href, label }),
		);
		expect(profiles).toEqual([
			{ href: waxers[waxer].profiles.instagram, label: labels[0] },
			{ href: waxers[waxer].profiles.tiktok, label: labels[1] },
		]);
		// No menu to pick a studio from, and no sign of the other one.
		expect(html).not.toMatch(/<button\b/u);
		expect(html).not.toContain(waxers[other].studio);
	},
);
