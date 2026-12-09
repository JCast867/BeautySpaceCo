import { createElement } from "react";
import type { RouteObject } from "react-router";

import { Layout } from "../components/Layout.tsx";
import { waxerKeys, waxers } from "../config/waxers.ts";
import { Home } from "../pages/Home.tsx";
import { NotFound } from "../pages/NotFound.tsx";
import { Waxer } from "../pages/Waxer.tsx";

/**
 * The same pages in both languages: English at /, Spanish under /es.
 * The build writes each page as its own HTML file, so a page added here
 * also needs an entry in src/routes/htmlPages.ts and a rule in
 * netlify.toml; the sitemap is generated from that list.
 * src/tests/notFound.test.mts checks that they agree.
 *
 * Never make a route lazy: a lazy route draws a placeholder while the
 * browser takes over the written page, and that wouldn't match it.
 */
const children: RouteObject[] = [
	{ index: true, Component: Home },
	// Each waxer's own page, like /cherry-glow.
	...waxerKeys.map((key) => ({
		path: waxers[key].slug,
		element: createElement(Waxer, { waxer: key }),
	})),
	// Any other address, like an old link or a typo.
	{ path: "*", Component: NotFound },
];

export const routes: RouteObject[] = [
	{
		path: "/",
		Component: Layout,
		children,
	},
	{
		path: "/es",
		Component: Layout,
		children,
	},
];
