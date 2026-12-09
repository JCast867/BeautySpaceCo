import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { RouteObject } from "react-router";
import { MemoryRouter, matchRoutes } from "react-router";
import { expect, test } from "vitest";

import { readFileSync } from "node:fs";

import { bookingLinks } from "../config/site.ts";
import { homePaths } from "../locales/language.ts";
import { Home } from "../pages/Home.tsx";
import { NotFound } from "../pages/NotFound.tsx";
import { htmlFileFor, htmlPages } from "../routes/htmlPages.ts";
import { routes } from "../routes/routes.ts";

/** The page component the site shows at an address. */
function pageAt(path: string) {
	return matchRoutes(routes, path)?.at(-1)?.route.Component;
}

/** Every address the app has a page for, like /es. Catch-alls aren't pages. */
function pagePaths(branch: readonly RouteObject[], parent = ""): string[] {
	return branch.flatMap((route) => {
		if (route.index === true) {
			return [parent === "" ? "/" : parent];
		}
		if (route.path === undefined || route.path.includes("*")) {
			return [];
		}
		const path = `${parent}/${route.path}`
			.replaceAll(/\/+/gu, "/")
			.replace(/(.)\/$/u, "$1");
		return route.children === undefined
			? [path]
			: pagePaths(route.children, path);
	});
}

type Redirect = {
	from: string;
	to: string;
	status: number;
	force: boolean;
};

/** The [[redirects]] rules in netlify.toml, in the order Netlify tries them. */
function netlifyRedirects(): Redirect[] {
	const toml = readFileSync(
		new URL("../../netlify.toml", import.meta.url),
		"utf8",
	);
	return toml
		.split(/^(?=\[)/mu)
		.filter((table) => table.startsWith("[[redirects]]"))
		.map((table) => ({
			from: /^\s*from\s*=\s*"([^"]*)"/mu.exec(table)?.[1] ?? "",
			to: /^\s*to\s*=\s*"([^"]*)"/mu.exec(table)?.[1] ?? "",
			status: Number(/^\s*status\s*=\s*(\d+)/mu.exec(table)?.[1]),
			force: /^\s*force\s*=\s*true\b/mu.test(table),
		}));
}

function render(path: string) {
	return renderToStaticMarkup(
		createElement(
			MemoryRouter,
			{ initialEntries: [path] },
			createElement(NotFound),
		),
	);
}

/** Each link's address and the name a screen reader announces for it. */
function links(html: string) {
	return Array.from(
		html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gu),
		([, attributes = "", inner = ""]) => ({
			href: /\bhref="([^"]*)"/u.exec(attributes)?.[1] ?? "",
			name:
				/\baria-label="([^"]*)"/u.exec(attributes)?.[1] ??
				inner
					.replaceAll(/<span aria-hidden="true".*?<\/span>/gu, "")
					.replaceAll(/<[^>]*>/gu, ""),
		}),
	);
}

// Where the not-found page's home links lead, with or without a trailing slash.
for (const path of [...Object.values(homePaths), "/es/"]) {
	test(`${path} shows the home page`, () => {
		expect(pageAt(path)).toBe(Home);
	});
}

// Typos and old links in both languages. /services and /es/services used
// to be empty placeholder pages.
for (const path of [
	"/missing-page",
	"/services",
	"/essential",
	"/es/services",
	"/es/pagina/perdida",
]) {
	test(`${path} shows the not-found page`, () => {
		expect(pageAt(path)).toBe(NotFound);
	});
}

test.each([
	{
		path: "/missing-page",
		strip: ["Vol. 1 No. 404", "East Dundee, IL", "Page not found"],
		first: "Wrong page.",
		second: "Right place.",
		book: "Book now",
		links: [
			{ href: "/", name: "Back to home" },
			{ href: bookingLinks.bareSkinCo, name: "Book with Bare Skin Co" },
			{
				href: bookingLinks.cherryGlowStudio,
				name: "Book with Cherry Glow Studio",
			},
		],
		alt: "The two estheticians behind Bare Skin Co and Cherry Glow Studio, reading a newspaper together",
		caption: "We checked every page.",
	},
	{
		path: "/es/pagina-perdida",
		strip: ["Vol. 1 Núm. 404", "East Dundee, IL", "Página no encontrada"],
		first: "Página equivocada.",
		second: "Lugar correcto.",
		book: "Reservar cita",
		links: [
			{ href: "/es", name: "Volver al inicio" },
			{
				href: bookingLinks.bareSkinCo,
				name: "Reservar con Bare Skin Co",
			},
			{
				href: bookingLinks.cherryGlowStudio,
				name: "Reservar con Cherry Glow Studio",
			},
		],
		alt: "Las dos esteticistas detrás de Bare Skin Co y Cherry Glow Studio, leyendo juntas un periódico",
		caption: "Revisamos cada página.",
	},
])(
	"not-found page at $path is translated and keeps the way home in its language",
	({ path, strip, first, second, book, links: expected, alt, caption }) => {
		const html = render(path);
		for (const part of strip) {
			expect(html).toContain(`>${part}</span>`);
		}
		expect(html).toMatch(
			new RegExp(
				`<h1 id="not-found-heading"[^>]*><span[^>]*>${first}</span><span[^>]*>${second}</span></h1>`,
				"u",
			),
		);
		// Home, then the card that books with either studio.
		expect(links(html)).toEqual(expected);
		expect(html).toMatch(
			new RegExp(`<summary\\b[^>]*>${book}</summary>`, "u"),
		);
		expect(html).toContain(`alt="${alt}"`);
		expect(html).toContain(`>${caption}</figcaption>`);
	},
);

/** Sorts rules by address, where their order among themselves doesn't matter. */
function byFrom(a: Redirect, b: Redirect) {
	return a.from.localeCompare(b.from);
}

// The build writes a file for each page in src/routes/htmlPages.ts, so the
// app's routes, that list and netlify.toml have to agree. A page without
// its rule could load with the wrong status, or not at all.
test("htmlPages.ts lists every page the app has", () => {
	expect(
		htmlPages
			.filter(({ status }) => status === 200)
			.map(({ path }) => path)
			.toSorted(),
	).toEqual(pagePaths(routes).toSorted());
});

// / is index.html itself, so Netlify serves it without a rule.
const pages = htmlPages.filter(
	({ path, status }) => status === 200 && path !== "/",
);
const notFound = htmlPages.filter(({ status }) => status === 404);

test("netlify.toml serves each page's own file and anything else a 404 in its language", () => {
	const rules = netlifyRedirects();
	const caseRules = rules.slice(0, 3);
	const pageRules = rules.slice(3, 3 + pages.length);
	const lastRules = rules.slice(3 + pages.length);

	// Other casings of /es go to /es first, so the language never depends
	// on letter case.
	expect(caseRules).toEqual(
		["ES", "Es", "eS"].map((prefix) => ({
			from: `/${prefix}/*`,
			to: "/es/:splat",
			status: 301,
			force: true,
		})),
	);
	// Each page's own file, in any order, all before the 404 rules (/es/*
	// also matches /es).
	expect(pageRules.toSorted(byFrom)).toEqual(
		pages
			.map(({ path }) => ({
				from: path,
				to: `/${htmlFileFor(path)}`,
				status: 200,
				force: false,
			}))
			.toSorted(byFrom),
	);
	// The not-found pages' own addresses, then their files, which go to
	// those addresses, then everything else, Spanish first: Netlify uses
	// the first rule that matches.
	expect(lastRules).toEqual([
		...notFound.map(({ path }) => ({
			from: path,
			to: `/${htmlFileFor(path)}`,
			status: 404,
			force: true,
		})),
		...notFound.map(({ path }) => ({
			from: `/${htmlFileFor(path)}`,
			to: path,
			status: 301,
			force: true,
		})),
		{ from: "/es/*", to: "/es/404.html", status: 404, force: false },
		{ from: "/*", to: "/404.html", status: 404, force: false },
	]);
});
