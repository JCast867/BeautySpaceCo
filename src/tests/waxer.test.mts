import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, matchRoutes } from "react-router";
import { expect, test } from "vitest";

import { siteOrigin, siteUrl, studioAddress } from "../config/site.ts";
import type { WaxerKey } from "../config/waxers.ts";
import { waxerAt, waxerKeys, waxerPath, waxers } from "../config/waxers.ts";
import { NotFound } from "../pages/NotFound.tsx";
import { Waxer } from "../pages/Waxer.tsx";
import { routes } from "../routes/routes.ts";

/** The route the app uses for an address. */
function routeAt(path: string) {
	return matchRoutes(routes, path)?.at(-1)?.route;
}

/** The page the app shows at an address, without the header and footer. */
function render(path: string) {
	return renderToStaticMarkup(
		createElement(
			MemoryRouter,
			{ initialEntries: [path] },
			routeAt(path)?.element,
		),
	);
}

/** Undoes React's escapes in text and attributes. */
function decode(html: string) {
	return html.replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
}

/** The text a visitor reads: tags become spaces, spaces collapse. */
function readable(html: string) {
	return decode(html.replaceAll(/<[^>]*>/gu, " "))
		.replaceAll(/\s+/gu, " ")
		.trim();
}

/** Where each link leads, and the name a screen reader announces for it. */
function links(html: string) {
	return Array.from(
		html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gsu),
		([, attributes = "", inner = ""]) => ({
			href: decode(/\bhref="([^"]*)"/u.exec(attributes)?.[1] ?? ""),
			name:
				/\baria-label="([^"]*)"/u.exec(attributes)?.[1] ??
				readable(
					inner.replaceAll(
						/<span aria-hidden="true".*?<\/span>/gu,
						"",
					),
				),
		}),
	);
}

/** A meta tag's content, by its name or property. */
function meta(html: string, attribute: "name" | "property", value: string) {
	return decode(
		new RegExp(`<meta ${attribute}="${value}" content="([^"]*)"`, "u").exec(
			html,
		)?.[1] ?? "",
	);
}

/** The page's title, description and canonical and link-preview tags, which React moves into the document's head. */
function metadata(html: string) {
	return {
		title: decode(/<title>([^<]*)<\/title>/u.exec(html)?.[1] ?? ""),
		description: meta(html, "name", "description"),
		canonical: decode(
			/<link rel="canonical" href="([^"]*)"/u.exec(html)?.[1] ?? "",
		),
		url: meta(html, "property", "og:url"),
		image: meta(html, "property", "og:image"),
		card: meta(html, "name", "twitter:card"),
	};
}

/** Whose page the app shows at an address, if it's a waxer's page. */
function waxerPageAt(path: string) {
	const element = routeAt(path)?.element;
	return isValidElement<{ waxer: WaxerKey }>(element) &&
		element.type === Waxer
		? element.props.waxer
		: undefined;
}

for (const key of waxerKeys) {
	for (const language of ["en", "es"] as const) {
		const path = waxerPath(key, language);
		test(`${path} is ${waxers[key].name}'s page`, () => {
			expect(waxerPageAt(path)).toBe(key);
			expect(waxerAt(path)).toBe(key);
			expect(waxerAt(`${path.toUpperCase()}/`)).toBe(key);
		});
	}
}

test("an address under a waxer's page is still not found", () => {
	expect(routeAt("/cherry-glow/extra")?.Component).toBe(NotFound);
	expect(waxerAt("/cherry-glow/extra")).toBeUndefined();
	expect(waxerAt("/")).toBeUndefined();
});

test.each([
	{
		path: "/cherry-glow",
		waxer: "cherryGlowStudio",
		other: "bareSkinCo",
		text: [
			"Hi, I'm Estefania, the waxer behind Cherry Glow Studio. I'm passionate about helping you feel confident",
			"I can't wait to meet you! Estefania Licensed esthetician",
			"Where to find me",
			"By appointment only",
		],
		book: "Book with Estefania",
		profiles: [
			"Cherry Glow Studio on Instagram",
			"Cherry Glow Studio on TikTok",
		],
		directions: "Get directions",
		map: "Map: Beauty Space Co is on Main Street in East Dundee, on the east side of the Fox River",
		alt: "Estefania of Cherry Glow Studio sitting on the studio floor with a rotary phone, surrounded by waxing posters",
	},
	{
		path: "/es/cherry-glow",
		waxer: "cherryGlowStudio",
		other: "bareSkinCo",
		text: [
			"Hola, soy Estefania, la esteticista detrás de Cherry Glow Studio. Me apasiona ayudarte",
			"¡Ya quiero conocerte! Estefania Esteticista con licencia",
			"Dónde encontrarme",
			"Solo con cita",
		],
		book: "Reservar con Estefania",
		profiles: [
			"Cherry Glow Studio en Instagram",
			"Cherry Glow Studio en TikTok",
		],
		directions: "Cómo llegar",
		map: "Mapa: Beauty Space Co está en Main Street, en East Dundee, del lado este del río Fox",
		alt: "Estefania de Cherry Glow Studio sentada en el piso del estudio con un teléfono de disco, rodeada de carteles de depilación",
	},
	{
		path: "/bare-skin",
		waxer: "bareSkinCo",
		other: "cherryGlowStudio",
		text: [
			"Hi I’m Giselle, the esthetician behind Bare Skin Co! I’ve been a licensed esthetician for 3 years and have spent the last 2 years specializing in full-body waxing.",
			"Whether it’s your first wax or you’ve been waxing for years",
			"I look forward to being a part of your self-care routine! Giselle Licensed esthetician",
			"Where to find me",
			"By appointment only",
		],
		book: "Book with Giselle",
		profiles: ["Bare Skin Co on Instagram", "Bare Skin Co on TikTok"],
		directions: "Get directions",
		map: "Map: Beauty Space Co is on Main Street in East Dundee, on the east side of the Fox River",
		alt: "Giselle of Bare Skin Co, seated on a stool in a brown blazer and holding a martini glass of wax beads",
	},
	{
		path: "/es/bare-skin",
		waxer: "bareSkinCo",
		other: "cherryGlowStudio",
		text: [
			"¡Hola! Soy Giselle, la esteticista detrás de Bare Skin Co. Obtuve mi licencia de esteticista hace tres años y en los últimos dos me he especializado en la depilación de cuerpo completo con cera.",
			"Tanto si es tu primera depilación con cera como si llevas años depilándote",
			"¡Me encantará formar parte de tu rutina de cuidado personal! Giselle Esteticista con licencia",
			"Dónde encontrarme",
			"Solo con cita",
		],
		book: "Reservar con Giselle",
		profiles: ["Bare Skin Co en Instagram", "Bare Skin Co en TikTok"],
		directions: "Cómo llegar",
		map: "Mapa: Beauty Space Co está en Main Street, en East Dundee, del lado este del río Fox",
		alt: "Giselle de Bare Skin Co, sentada en un banco con un blazer café, sosteniendo una copa de martini con perlas de cera",
	},
] as const)(
	"$path introduces her in its language and ends with where to find the studio",
	({
		path,
		waxer: key,
		other,
		text,
		book,
		profiles,
		directions,
		map,
		alt,
	}) => {
		const html = render(path);
		const waxer = waxers[key];
		expect(html).toMatch(
			new RegExp(`<h1 id="waxer-heading"[^>]*>${waxer.studio}</h1>`, "u"),
		);
		for (const line of text) {
			expect(readable(html)).toContain(line);
		}
		// Booking with her, her own profiles, then directions to the studio.
		expect(links(html)).toEqual([
			{ href: waxer.booking, name: book },
			{ href: waxer.profiles.instagram, name: profiles[0] },
			{ href: waxer.profiles.tiktok, name: profiles[1] },
			{ href: studioAddress.directions, name: directions },
		]);
		expect(readable(html)).toContain(
			`${studioAddress.street} ${studioAddress.suite} ${studioAddress.town}`,
		);
		expect(html).toContain(`role="img" aria-label="${map}"`);
		expect(html).toContain(`alt="${alt}"`);
		// Her page is hers alone: the other waxer and her studio never come up.
		expect(readable(html)).not.toContain(waxers[other].studio);
		expect(readable(html)).not.toContain(waxers[other].name);
	},
);

// The tab and search results name her studio alone, never "Giselle of
// Bare Skin Co". Her own name is only in the description.
test.each([
	{
		path: "/bare-skin",
		title: "Bare Skin Co",
		description:
			"Bare Skin Co offers waxing by appointment with Giselle, a licensed esthetician in East Dundee, Illinois.",
		image: "share-bare-skin.jpg",
	},
	{
		path: "/es/bare-skin",
		title: "Bare Skin Co",
		description:
			"Bare Skin Co ofrece depilación con cera en East Dundee, Illinois. Giselle, esteticista con licencia, atiende con cita previa.",
		image: "share-bare-skin.jpg",
	},
	{
		path: "/cherry-glow",
		title: "Cherry Glow Studio",
		description:
			"Cherry Glow Studio offers waxing by appointment with Estefania, a licensed esthetician in East Dundee, Illinois.",
		image: "share-cherry-glow.jpg",
	},
	{
		path: "/es/cherry-glow",
		title: "Cherry Glow Studio",
		description:
			"Cherry Glow Studio ofrece depilación con cera en East Dundee, Illinois. Estefania, esteticista con licencia, atiende con cita previa.",
		image: "share-cherry-glow.jpg",
	},
] as const)(
	"$path is titled with her studio's name alone",
	({ path, title, description, image }) => {
		const { image: preview, ...tags } = metadata(render(path));
		expect(tags).toEqual({
			title,
			description,
			canonical: siteUrl(path),
			url: siteUrl(path),
			card: "summary_large_image",
		});
		// Her own preview image, at its full address on the live site.
		expect(preview.startsWith(`${siteOrigin}/`)).toBe(true);
		expect(preview.endsWith(`/${image}`)).toBe(true);
	},
);
