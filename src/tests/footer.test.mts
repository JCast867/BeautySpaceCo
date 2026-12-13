import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { Footer } from "../components/Footer.tsx";
import { bookingLinks } from "../config/site.ts";
import { waxers } from "../config/waxers.ts";

/** The link to this page in the other language: where it leads, its language and its name. */
function languageLink(html: string) {
	const [, href, language, name] =
		/<a href="([^"]+)" hrefLang="(\w+)" lang="\w+"[^>]*>([^<]+)<\/a>/iu.exec(
			html,
		) ?? [];
	return { href, language, name };
}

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
		other: { href: "/es", language: "es", name: "Se habla español" },
		details: ["Serving East &amp; West Dundee", "Waxing + brows"],
		instagram: "Follow us on Instagram",
	},
	{
		path: "/es",
		home: "/es",
		other: { href: "/", language: "en", name: "We speak English" },
		details: ["Atendemos East y West Dundee", "Depilación + cejas"],
		instagram: "Síguenos en Instagram",
	},
])(
	"footer at $path translates its details and social labels and leads home",
	({ path, home, other, details, instagram }) => {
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
		expect(html).toContain(`aria-label="${instagram}"`);

		// The last detail is this page in the other language, in that
		// language's words, after its separator.
		expect(languageLink(html)).toEqual(other);
		expect(html).toMatch(
			/<li><span aria-hidden="true"[^>]*>\/<\/span><a href="[^"]+" hrefLang="\w+"[^>]*>[^<]+<\/a><\/li><\/ul>/u,
		);

		// Every page has its own booking button, so the footer doesn't.
		for (const link of Object.values(bookingLinks)) {
			expect(html).not.toContain(`href="${link}"`);
		}
		// The year the site was built: the page is drawn ahead of time.
		expect(html).toContain(`>© ${__BUILD_YEAR__} Beauty Space Co</p>`);
	},
);

test.each([
	{
		path: "/bare-skin",
		waxer: "bareSkinCo",
		other: "cherryGlowStudio",
		labels: ["Bare Skin Co on Instagram", "Bare Skin Co on TikTok"],
		alternate: {
			href: "/es/bare-skin",
			language: "es",
			name: "Se habla español",
		},
	},
	{
		path: "/es/cherry-glow",
		waxer: "cherryGlowStudio",
		other: "bareSkinCo",
		labels: [
			"Cherry Glow Studio en Instagram",
			"Cherry Glow Studio en TikTok",
		],
		alternate: {
			href: "/cherry-glow",
			language: "en",
			name: "We speak English",
		},
	},
] as const)(
	"footer on $path links straight to her own profiles and leaves out the other studio",
	({ path, waxer, other, labels, alternate }) => {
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
		// Her page in the other language, not the other language's home.
		expect(languageLink(html)).toEqual(alternate);
	},
);
