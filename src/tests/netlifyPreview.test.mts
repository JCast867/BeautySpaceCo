import { expect, test } from "vitest";

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
	netlifyAnswer,
	netlifyMiddleware,
	notFoundPages,
} from "../../scripts/netlifyPreview.mts";
import { htmlFileFor, htmlPages } from "../routes/htmlPages.ts";

// `pnpm preview` and the browser tests rely on the preview answering like
// Netlify. These are the answers Netlify gave on the live site, applied to
// this site's files.

/** dist/'s files, keyed the way the preview lists them. */
const files = new Map(
	[
		...htmlPages.map(({ path }) => `/${htmlFileFor(path)}`),
		"/favicon.ico",
		"/assets/index-a1B2.js",
	].map((file) => [file.toLowerCase(), file]),
);

test.each([
	// Each page, at its address or its file's name.
	["/", "/index.html"],
	["/es", "/es.html"],
	["/bare-skin", "/bare-skin.html"],
	["/bare-skin.html", "/bare-skin.html"],
	["/index.html", "/index.html"],
	// Netlify decodes escapes like %2D, folds repeated slashes and ignores
	// trailing ones.
	["/bare%2Dskin", "/bare-skin.html"],
	["/%65s/bare-skin", "/es/bare-skin.html"],
	["/es//bare-skin", "/es/bare-skin.html"],
	["//es/bare-skin", "/es/bare-skin.html"],
	["//index.html", "/index.html"],
	["//", "/index.html"],
	["///", "/index.html"],
	["/es/", "/es.html"],
	["/bare-skin//", "/bare-skin.html"],
	// It finds files in any letter case, and sends them by their own name.
	["/Bare-Skin", "/bare-skin.html"],
	["/FAVICON.ICO", "/favicon.ico"],
	["/assets/INDEX-A1B2.JS", "/assets/index-a1B2.js"],
	// Its file lookup decodes %2F too, which its rules don't.
	["/favicon.ico%2F", "/favicon.ico"],
	["/es%2Fbare-skin", "/es/bare-skin.html"],
])("%s answers 200 with %s", (pathname, file) => {
	expect(netlifyAnswer(pathname, files)).toEqual({ status: 200, file });
});

test.each([
	["/nope", "/404.html"],
	["/es/nope", "/es/404.html"],
	["/%65s/nope", "/es/404.html"],
	["//es/nope", "/es/404.html"],
	["/cherry-glow/extra", "/404.html"],
	// The not-found pages' own addresses, through the forced rules.
	["/404", "/404.html"],
	["/es/404/", "/es/404.html"],
	// The Kelvin sign isn't a k, and a dot segment isn't resolved.
	["/bare-s%E2%84%AAin", "/404.html"],
	["/es/%2E/bare-skin", "/es/404.html"],
	// %73 is decoded, and %E9, which isn't a character, stays as it is.
	["/e%73/%E9", "/es/404.html"],
])("%s answers 404 with %s", (pathname, file) => {
	expect(netlifyAnswer(pathname, files)).toEqual({ status: 404, file });
});

test.each([
	// /es in any other letter case, through the forced rules.
	["/ES", "/es/"],
	["/ES/", "/es/"],
	["/Es/bare-skin", "/es/bare-skin"],
	["/eS/nope", "/es/nope"],
	["//ES/nope", "/es/nope"],
	["/%45S/nope", "/es/nope"],
	// The not-found pages' files go to their addresses.
	["/404.html", "/404"],
	["/es/404.html", "/es/404"],
	["/404.HTML", "/404"],
	// Every other spelling of /index.
	["/index", "/"],
	["/INDEX", "/"],
	["/index/", "/"],
	["/index.HTML", "/"],
	["/index.html/", "/"],
	// Only / and /index.html, once repeated slashes are folded, are served
	// as they are, as on the live site.
	["/%69ndex.html", "/"],
	["/index%2Ehtml", "/"],
	["/%2Findex.html", "/"],
	["/%2F", "/"],
	["/%2f", "/"],
	["/%2F%2F", "/"],
])("%s redirects to %s", (pathname, location) => {
	expect(netlifyAnswer(pathname, files)).toEqual({ status: 301, location });
});

test("the preview's not-found pages are the site's", () => {
	expect(Object.fromEntries(notFoundPages)).toEqual(
		Object.fromEntries(
			htmlPages
				.filter(({ status }) => status === 404)
				.map(({ path }) => [path, `/${htmlFileFor(path)}`]),
		),
	);
});

/** What the preview's request handler did with a request, sent as written. */
function handle(target: string) {
	const outDir = mkdtempSync(join(tmpdir(), "netlify-preview-"));
	for (const file of [
		"index.html",
		"404.html",
		"es/404.html",
		"favicon.ico",
		"Beauty Space #1.pdf",
		"hours&location.mjs",
	]) {
		mkdirSync(dirname(join(outDir, file)), { recursive: true });
		writeFileSync(join(outDir, file), file);
	}
	const request = { method: "GET", url: target };
	let location = "";
	let contentType = "";
	let body = "";
	let passedOn = "";
	const response = {
		statusCode: 0,
		setHeader(name: string, value: string) {
			if (name === "Location") {
				location = value;
			} else if (name === "Content-Type") {
				contentType = value;
			}
		},
		end(sent?: Buffer) {
			body = sent?.toString() ?? "";
		},
	};
	netlifyMiddleware(outDir)(request, response, () => {
		passedOn = request.url;
	});
	return {
		status: response.statusCode,
		location,
		contentType,
		body,
		passedOn,
	};
}

// Browsers resolve /./ before they ask, but other clients send it as is.
// The handler reads the path exactly as sent, as Netlify does.
test.each(["/./favicon.ico", "/%2E/favicon.ico", "/x/../favicon.ico"])(
	"the handler answers %s with the not-found page, as Netlify does",
	(target) => {
		expect(handle(target)).toMatchObject({ status: 404, body: "404.html" });
	},
);

test("the handler serves a file, and reads a proxy-style target by its path", () => {
	expect(handle("/favicon.ico?v=2")).toMatchObject({
		passedOn: "/favicon.ico?v=2",
	});
	expect(handle("http://localhost:4173/favicon.ico")).toMatchObject({
		passedOn: "/favicon.ico",
	});
	// Vite's file serving can't find a file with a # in its name, so the
	// handler sends it itself.
	expect(handle("/Beauty%20Space%20%231.pdf")).toMatchObject({
		status: 200,
		contentType: "application/pdf",
		body: "Beauty Space #1.pdf",
		passedOn: "",
	});
	// With the content type Vite's file serving would give it, so a
	// browser runs a module sent this way.
	expect(handle("/hours%26location.mjs")).toMatchObject({
		status: 200,
		contentType: "text/javascript",
		body: "hours&location.mjs",
		passedOn: "",
	});
	expect(handle("/ES/nope?x=1")).toMatchObject({
		status: 301,
		location: "/es/nope?x=1",
	});
});
