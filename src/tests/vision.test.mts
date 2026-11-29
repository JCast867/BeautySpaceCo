import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { getNavigation } from "../locales/navigation.ts";
import { Home } from "../pages/Home.tsx";

test.each([
	{
		path: "/",
		language: "en",
		first: "Two girls.",
		second: "Same vision.",
		alt: "The two estheticians behind Bare Skin Co and Cherry Glow Studio, standing back to back",
	},
	{
		path: "/es",
		language: "es",
		first: "Dos chicas.",
		second: "Una misma visión.",
		alt: "Las dos esteticistas detrás de Bare Skin Co y Cherry Glow Studio, espalda con espalda",
	},
] as const)(
	"homepage at $path has a translated about section the About link can reach",
	({ path, language, first, second, alt }) => {
		const html = renderToStaticMarkup(
			createElement(
				MemoryRouter,
				{ initialEntries: [path] },
				createElement(Home),
			),
		);
		const aboutLink = getNavigation(language).find(
			({ to }) => to === "#about",
		);
		expect(aboutLink).toBeDefined();
		expect(html).toContain('id="about"');
		expect(html).toContain(`>${first}</span>`);
		expect(html).toContain(`>${second}</span>`);
		expect(html).toContain(`alt="${alt}"`);
	},
);
