import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter } from "react-router";

import { App } from "../App.tsx";
import { routes } from "../routes/routes.ts";

/**
 * The whole site at an address, header to footer, as React first draws it.
 * React puts the page's title and meta tags at the start of the markup.
 */
export function renderApp(path: string) {
	return renderToStaticMarkup(
		createElement(App, {
			router: createMemoryRouter(routes, { initialEntries: [path] }),
		}),
	);
}

/** Each link's address and its language, for the links to the other language. */
export function languageLinks(html: string) {
	return Array.from(
		html.matchAll(/<a href="([^"]+)" hrefLang="(\w+)" lang="\w+"/giu),
		([, href = "", language = ""]) => ({ href, language }),
	);
}
