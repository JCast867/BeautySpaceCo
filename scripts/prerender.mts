// The build's last step: writes each page's HTML into dist/, drawn by the
// server bundle that `vite build` made in dist-ssr/, along with
// robots.txt, sitemap.xml and llms.txt. Any problem stops the build, so
// Netlify keeps the last good version online.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// React's production build; the pages come out the same either way.
process.env["NODE_ENV"] ??= "production";

const dist = path.join(import.meta.dirname, "..", "dist");

type ServerEntry = {
	prerenderPages: (
		template: string,
	) => Promise<
		Array<{ file: string; html: string; path: string; linked: string[] }>
	>;
	siteFiles: () => Array<{ file: string; text: string }>;
};

function isServerEntry(value: unknown): value is ServerEntry {
	return (
		typeof value === "object" &&
		value !== null &&
		"prerenderPages" in value &&
		typeof value.prerenderPages === "function" &&
		"siteFiles" in value &&
		typeof value.siteFiles === "function"
	);
}

/**
 * Every regular file in a folder and its subfolders, as an address like
 * /assets/hero-….webp, with its exact letter case, so the check answers
 * the same on a Mac as on Netlify's Linux. A folder isn't a file.
 */
async function filesIn(folder: string) {
	const entries = await readdir(folder, {
		recursive: true,
		withFileTypes: true,
	});
	return entries
		.filter((entry) => entry.isFile())
		.map(
			(entry) =>
				`/${path
					.relative(folder, path.join(entry.parentPath, entry.name))
					.split(path.sep)
					.join("/")}`,
		);
}

// Loaded through an address worked out at run time: the bundle doesn't
// exist yet when tsc checks this file, so a plain path wouldn't compile.
const entry: unknown = await import(
	new URL("../dist-ssr/entryServer.js", import.meta.url).href
);
if (!isServerEntry(entry)) {
	throw new Error(
		"dist-ssr/entryServer.js should export prerenderPages and siteFiles.",
	);
}

const template = await readFile(path.join(dist, "index.html"), "utf8");
const pages = await entry.prerenderPages(template);
const files = [
	...pages.map(({ file, html }) => ({ file, text: html })),
	...entry.siteFiles(),
];

// The server bundle works out asset addresses but never writes the files,
// so a page could link one the browser build didn't make. The files and
// pages this step writes count as there.
const available = new Set([
	...(await filesIn(dist)),
	...files.map(({ file }) => `/${file}`),
	...pages.map(({ path: page }) => page),
]);
const missing = pages.flatMap(({ file, linked }) =>
	linked
		.filter((address) => !available.has(address))
		.map((address) => `${file} links ${address}`),
);
if (missing.length > 0) {
	throw new Error(
		`Pages link files or pages the build doesn't write:\n${missing.join("\n")}`,
	);
}

await Promise.all(
	files.map(async ({ file, text }) => {
		const target = path.join(dist, file);
		await mkdir(path.dirname(target), { recursive: true });
		await writeFile(target, text);
	}),
);
process.stdout.write(`Prerendered ${String(pages.length)} pages\n`);
