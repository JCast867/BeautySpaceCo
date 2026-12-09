// Makes `vite preview` answer the way Netlify answers this site, so the
// browser tests see the same pages and status codes. It follows
// netlify.toml's rules, and what Netlify was seen to do on the live site
// (probed with curl --path-as-is on 2026-12-05):
// - its rules read an address as netlifyPath does: escapes like %2D
//   decoded (%2F stays a character) and repeated slashes folded, with
//   trailing slashes ignored, and they match letter case exactly;
// - its file lookup decodes every escape, %2F included, even in the middle
//   of a path (/assets%2Findex-….js gave 200 on 2026-12-06), and finds
//   files in any letter case;
// - neither resolves dot segments like /./ (/./favicon.ico and
//   /%2E/favicon.ico gave 404); at the root alone, the live edge answered
//   /%2E with a 301 to / and /%2E%2E with 400, which the preview doesn't
//   copy: browsers resolve those themselves, so only raw HTTP clients
//   send them (checked on 2026-12-07);
// - every spelling of /, /index or /index.html redirects to /, except /
//   and /index.html themselves once repeated slashes are folded: // and
//   //index.html are served too, while /%2F and /%69ndex.html redirect
//   (/%2F checked on 2026-12-07).
// Netlify itself still needs checking on a Deploy Preview.
import { lookup } from "mrmime";
import type { Plugin } from "vite";

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { netlifyPath } from "../src/routes/netlifyPath.ts";

/** What the preview sends for an address. */
export type Answer =
	/** A file in dist/, like /bare-skin.html. */
	| { status: 200; file: string }
	| { status: 301; location: string }
	/** The not-found page to send. */
	| { status: 404; file: string };

/** The not-found pages' addresses, and the file each is written to. */
export const notFoundPages: ReadonlyMap<string, string> = new Map([
	["/404", "/404.html"],
	["/es/404", "/es/404.html"],
]);

/** Folds letter case for A to Z only, for the file lookup, which ignores case; Netlify's rules match case exactly. */
function lowerCase(text: string) {
	return text.replaceAll(/[A-Z]/gu, (letter) => letter.toLowerCase());
}

/**
 * A path as Netlify's file lookup reads it: every escape decoded, %2F
 * included (the live site served /favicon.ico%2F as the icon), and
 * repeated slashes folded. A bad escape leaves it as the rules read it.
 */
function lookupPath(rulePath: string) {
	let decoded = rulePath;
	try {
		decoded = decodeURIComponent(rulePath);
	} catch {
		// Not every escape is a character, like %E9.
	}
	return decoded.replaceAll(/\/{2,}/gu, "/");
}

/**
 * What Netlify sends for a path, given the files in dist/: each file's
 * path, like /assets/index-a1B2.js, keyed by that path in lower case.
 */
export function netlifyAnswer(
	pathname: string,
	files: ReadonlyMap<string, string>,
): Answer {
	const rulePath = netlifyPath(pathname);
	const ruleBare = rulePath.replace(/\/+$/u, "") || "/";

	// netlify.toml's forced rules come first. /es in any other letter case
	// goes to /es, and an empty splat gives /es/, as on Netlify.
	const casing = /^\/(?:ES|Es|eS)(?:\/(.*))?$/u.exec(rulePath);
	if (casing !== null) {
		return { status: 301, location: `/es/${casing[1] ?? ""}` };
	}
	const notFound = notFoundPages.get(ruleBare);
	if (notFound !== undefined) {
		return { status: 404, file: notFound };
	}

	const bare = lookupPath(rulePath).replace(/\/+$/u, "") || "/";
	const lower = lowerCase(bare);
	// The home page's file is served as it is only at / and /index.html,
	// once repeated slashes are folded, so // and //index.html too. Every
	// other spelling, like /%2F or /%69ndex.html, redirects to /.
	const folded = pathname.replaceAll(/\/{2,}/gu, "/");
	if (
		(lower === "/" || lower === "/index" || lower === "/index.html") &&
		folded !== "/" &&
		folded !== "/index.html"
	) {
		return { status: 301, location: "/" };
	}
	// A file in any letter case, then a page's own file.
	const file =
		bare === "/"
			? "/index.html"
			: (files.get(lower) ?? files.get(`${lower}.html`));
	if (file !== undefined) {
		// The not-found pages' files go to their addresses, which answer
		// 404, like netlify.toml's forced rules for /404.html and
		// /es/404.html.
		const ownAddress = [...notFoundPages].find(
			([, notFoundFile]) => notFoundFile === file,
		)?.[0];
		return ownAddress === undefined
			? { status: 200, file }
			: { status: 301, location: ownAddress };
	}
	// netlify.toml's last rules, /es/* and then /*.
	return {
		status: 404,
		file: /^\/es(?:\/|$)/u.test(ruleBare) ? "/es/404.html" : "/404.html",
	};
}

/**
 * dist/'s files, keyed by their path in lower case. Listed again for each
 * request, so a preview left running sees a new build.
 */
function filesIn(outDir: string) {
	return new Map(
		readdirSync(outDir, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => {
				const file = `/${path
					.relative(outDir, path.join(entry.parentPath, entry.name))
					.split(path.sep)
					.join("/")}`;
				return [lowerCase(file), file] as const;
			}),
	);
}

/** A name as Vite's file serving reads it back, with decodeURI. */
function readsBack(name: string) {
	try {
		return decodeURI(name);
	} catch {
		return "";
	}
}

/**
 * A file's content type, as Vite's own file serving gives it: the same
 * lookup (mrmime, which Vite bundles), with a charset for HTML only.
 */
function contentTypeOf(file: string) {
	const type = lookup(file) ?? "application/octet-stream";
	return type === "text/html" ? `${type};charset=utf-8` : type;
}

/** The parts of a request and its response the handler uses. */
type PreviewRequest = { method?: string | undefined; url?: string | undefined };
type PreviewResponse = {
	statusCode: number;
	setHeader: (name: string, value: string) => unknown;
	end: (body?: Buffer) => unknown;
};

/**
 * The preview's request handler for a built dist/ folder: it answers as
 * Netlify would, or hands a file's request on to Vite's file serving.
 */
export function netlifyMiddleware(outDir: string) {
	return (
		request: PreviewRequest,
		response: PreviewResponse,
		next: () => void,
	) => {
		if (request.method !== "GET" && request.method !== "HEAD") {
			next();
			return;
		}
		// The path exactly as it was sent: a URL parser would resolve /./
		// and /../, which Netlify doesn't. The answer only ever names a
		// file listed in dist/. A proxy-style target names the host first;
		// that part is dropped.
		const target = (request.url ?? "/").replace(
			/^[a-z][\d+.a-z-]*:\/\/[^/?#]*/iu,
			"",
		);
		const queryAt = target.indexOf("?");
		const pathname = queryAt === -1 ? target : target.slice(0, queryAt);
		const search = queryAt === -1 ? "" : target.slice(queryAt);
		const answer = netlifyAnswer(pathname, filesIn(outDir));
		if (answer.status === 200) {
			const name = answer.file
				.split("/")
				.map(encodeURIComponent)
				.join("/");
			if (readsBack(name) === answer.file) {
				// Vite's file serving sends it, by its exact name.
				request.url = `${name}${search}`;
				next();
			} else {
				// Vite's file serving reads a name with decodeURI, which
				// leaves %23 and the like escaped, so it would miss a file
				// with a # or ? in its name. This sends it instead.
				response.statusCode = 200;
				response.setHeader("Content-Type", contentTypeOf(answer.file));
				response.end(readFileSync(path.join(outDir, answer.file)));
			}
		} else if (answer.status === 301) {
			response.statusCode = 301;
			response.setHeader("Location", `${answer.location}${search}`);
			response.end();
		} else {
			// Vite's file serving would send it with a 200 status.
			response.statusCode = 404;
			response.setHeader("Content-Type", "text/html; charset=utf-8");
			response.end(readFileSync(path.join(outDir, answer.file)));
		}
	};
}

export function netlifyPreview(): Plugin {
	return {
		name: "netlify-preview",
		configurePreviewServer(server) {
			// Added here rather than in a returned function, so it runs
			// before Vite's own file serving and its single-page fallback.
			server.middlewares.use(
				netlifyMiddleware(
					path.resolve(
						server.config.root,
						server.config.build.outDir,
					),
				),
			);
		},
	};
}
