import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot, hydrateRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";

import "./index.css";
import { App } from "./App.tsx";
import { htmlPageAt, startAddress } from "./routes/htmlPages.ts";
import { routes } from "./routes/routes.ts";

const root = document.getElementById("root");
if (!root) {
	throw new Error("Missing root element.");
}
const html = document.documentElement;

/** The page the build wrote into this file, like /es/bare-skin. None in development. */
const servedPage = root.dataset["page"];

// While index.html's language script sends this visitor to /es, the page
// is hidden and about to go, so nothing starts.
if (html.hidden !== true) {
	// Netlify also serves a page at addresses the router reads as another
	// page, like /es//bare-skin or /bare-skin.html, so the router starts at
	// an address where it draws the page Netlify sent.
	const { pathname, search, hash } = window.location;
	const start = startAddress(pathname, servedPage);
	if (start !== pathname) {
		window.history.replaceState(
			window.history.state,
			"",
			`${start}${search}${hash}`,
		);
	}

	const app = (
		<StrictMode>
			<App router={createBrowserRouter(routes)} />
		</StrictMode>
	);
	if (
		servedPage !== undefined &&
		servedPage === htmlPageAt(window.location.pathname).path
	) {
		// The usual case: React takes over the page the build wrote.
		hydrateRoot(root, app, {
			onRecoverableError(error) {
				html.dataset["hydration"] = "failed";
				reportError(error);
			},
		});
	} else {
		// In development there's nothing written yet. Otherwise the server
		// sent a not-found page where the router draws another page, so
		// React draws that one from scratch, after dropping the written
		// page's head tags.
		if (servedPage !== undefined) {
			html.dataset["hydration"] = "skipped";
			removeWrittenHead();
		}
		// Drawn now, inside this script, so the browser still finds the
		// section the address names, like /#services, as in a page the build
		// wrote. Drawn in a later task, as createRoot alone draws, Chromium
		// had stopped looking, and the page stayed at its top.
		const reactRoot = createRoot(root);
		flushSync(() => {
			reactRoot.render(app);
		});
	}
}

function isMarker(node: ChildNode, text: string) {
	return node.nodeType === Node.COMMENT_NODE && node.nodeValue === text;
}

/** Removes the tags the build wrote between index.html's head markers. */
function removeWrittenHead() {
	const nodes = [...document.head.childNodes];
	const start = nodes.findIndex((node) => isMarker(node, "app-head"));
	const end = nodes.findIndex((node) => isMarker(node, "/app-head"));
	if (start !== -1 && end > start) {
		for (const node of nodes.slice(start + 1, end)) {
			node.remove();
		}
	}
}
