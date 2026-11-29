import { createElement } from "react";
import type { RouteObject } from "react-router";

import { Layout } from "../components/Layout.tsx";
import { waxerKeys, waxers } from "../config/waxers.ts";
import { Home } from "../pages/Home.tsx";
import { NotFound } from "../pages/NotFound.tsx";
import { Waxer } from "../pages/Waxer.tsx";

/**
 * The same pages in both languages: English at /, Spanish under /es.
 * Netlify only knows about real files, so each page added here also needs
 * a rule in netlify.toml, and an entry in public/sitemap.xml so search
 * engines find it. src/tests/notFound.test.mts checks that all three match.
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
