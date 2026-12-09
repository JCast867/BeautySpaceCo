// The build's server entry: `vite build` bundles this file into dist-ssr/
// (see vite.config.ts), and scripts/prerender.mts runs it in Node to
// write each page's HTML. It draws routes.ts through React Router's
// static router. It must never import main.tsx, which starts the
// browser's router and the app.
import { StrictMode } from "react";
import { prerender } from "react-dom/static";
import {
	createStaticHandler,
	createStaticRouter,
	StaticRouterProvider,
} from "react-router";

import { siteUrl } from "./config/site.ts";
import type { Rendered } from "./prerender/html.ts";
import {
	checkHtmlPage,
	fillTemplate,
	linkedPaths,
	splitRender,
} from "./prerender/html.ts";
import type { HtmlPage } from "./routes/htmlPages.ts";
import { htmlFileFor, htmlPages } from "./routes/htmlPages.ts";
import { routes } from "./routes/routes.ts";

export { siteFiles } from "./prerender/siteFiles.ts";

const handler = createStaticHandler(routes);

/** Draws one page the way the browser will, split into its head and its #root. */
export async function renderPage({
	path,
	language,
}: HtmlPage): Promise<Rendered> {
	const context = await handler.query(new Request(siteUrl(path)));
	if (context instanceof Response) {
		throw new TypeError(
			`${path} answered with a redirect instead of a page.`,
		);
	}
	const router = createStaticRouter(handler.dataRoutes, context);
	// No <head> element: React writes its own, holding the title, meta
	// tags, canonical link and image preloads. A <head> beside <body> would
	// shift every useId value, and the browser's menu ids wouldn't match.
	// hydrate={false} keeps the router's data script out of #root; these
	// pages load no data.
	const { prelude } = await prerender(
		<html lang={language}>
			<body>
				<div id="root">
					<StrictMode>
						<StaticRouterProvider
							router={router}
							context={context}
							hydrate={false}
						/>
					</StrictMode>
				</div>
			</body>
		</html>,
	);
	return splitRender(await new Response(prelude).text());
}

/**
 * Every page as a file for dist/, each filled into the built index.html and
 * checked, with the paths on this site it links. scripts/prerender.mts
 * checks that the build writes each of them.
 */
export async function prerenderPages(template: string) {
	const pages = await Promise.all(
		htmlPages.map(async (page) => {
			const file = htmlFileFor(page.path);
			const html = fillTemplate(template, page, await renderPage(page));
			return {
				file,
				html,
				path: page.path,
				linked: linkedPaths(html),
				problems: checkHtmlPage(html, page),
			};
		}),
	);
	const problems = pages.flatMap(({ file, problems: found }) =>
		found.map((problem) => `${file} ${problem}`),
	);
	if (problems.length > 0) {
		throw new Error(`Pages with problems:\n${problems.join("\n")}`);
	}
	return pages.map(({ file, html, path, linked }) => ({
		file,
		html,
		path,
		linked,
	}));
}
