import ts from "typescript";
import { expect, test } from "vitest";

import { execFileSync } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import config from "../../playwright.config.ts";
import { classParts, containerSizes, screenSizes } from "../prerender/html.ts";
import { sitePageTag } from "./billing.mts";

/** A file of the repo, as text. */
function read(path: string) {
	return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

/** The sizes a theme sets, like --breakpoint-md: 48rem, by name. */
function themeSizes(css: string, kind: "breakpoint" | "container") {
	return new Map(
		Array.from(
			css.matchAll(new RegExp(`--${kind}-([\\w-]+):\\s*([^;]+);`, "gu")),
			([, name = "", size = ""]) => [name, size.trim()],
		),
	);
}

// The build reads Tailwind's display classes with its own copy of
// Tailwind's sizes (src/prerender/html.ts), so a theme that changes a size
// must change that copy too.
test("the build's screen and container sizes are Tailwind's", () => {
	const tailwind = read("node_modules/tailwindcss/theme.css");
	const site = read("src/index.css");
	expect(screenSizes).toEqual(
		new Map([
			...themeSizes(tailwind, "breakpoint"),
			...themeSizes(site, "breakpoint"),
		]),
	);
	expect(containerSizes).toEqual(
		new Map([
			...themeSizes(tailwind, "container"),
			...themeSizes(site, "container"),
		]),
	);
});

/** A length in pixels, like 48rem or 900px. */
function pixels(length: string) {
	return (
		Number(length.replaceAll(/[^\d.]/gu, "")) *
		(length.endsWith("px") ? 1 : 16)
	);
}

/**
 * The ranges of screen widths between breakpoints, [from, to), that none
 * of these widths falls in.
 */
function rangesWithout(widths: readonly number[], edges: readonly number[]) {
	return [0, ...edges]
		.map((from, at) => [from, edges[at] ?? Number.POSITIVE_INFINITY])
		.filter(
			([from = 0, to = 0]) =>
				!widths.some((width) => width >= from && width < to),
		);
}

/** Every projectName in part of Playwright's JSON report: its suites, specs and tests. */
function projectNamesIn(value: unknown): string[] {
	if (Array.isArray(value)) {
		return value.flatMap(projectNamesIn);
	}
	if (typeof value !== "object" || value === null) {
		return [];
	}
	return Object.entries(value).flatMap(([key, inner]) =>
		key === "projectName" && typeof inner === "string"
			? [inner]
			: projectNamesIn(inner),
	);
}

/**
 * The projects of the tests in part of Playwright's JSON report that read
 * the site's own pages, which the billing spec tags so, unlike its
 * fixtures. The report lists a spec's tags without their @.
 */
function siteProjectsIn(value: unknown): string[] {
	if (Array.isArray(value)) {
		return value.flatMap(siteProjectsIn);
	}
	if (typeof value !== "object" || value === null) {
		return [];
	}
	if ("tags" in value && "tests" in value) {
		return Array.isArray(value.tags) &&
			value.tags.includes(sitePageTag.replace(/^@/u, ""))
			? projectNamesIn(value.tests)
			: [];
	}
	return Object.values(value).flatMap(siteProjectsIn);
}

/**
 * The projects that run the billing spec's tests of the site's own pages,
 * as Playwright itself picks them from playwright.config.ts: by each one's
 * test folder, testMatch and testIgnore, grep, and whether it runs by
 * default. A project that runs only fixtures reads no page of the site.
 * Listing the tests opens no browser and builds nothing. Playwright writes the list to a file of this
 * test's own, so a reporter setting in the environment, like
 * PLAYWRIGHT_JSON_OUTPUT_FILE on a build server, can't send it elsewhere.
 */
function projectsRunningBilling() {
	const folder = mkdtempSync(join(tmpdir(), "billing-projects-"));
	const list = join(folder, "list.json");
	let report: unknown;
	try {
		execFileSync(
			process.execPath,
			[
				createRequire(import.meta.url).resolve("@playwright/test/cli"),
				"test",
				"--list",
				"--reporter=json",
				"src/tests/a11y/billing.spec.mts",
			],
			{
				cwd: fileURLToPath(new URL("../..", import.meta.url)),
				env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: list },
				stdio: ["ignore", "ignore", "pipe"],
			},
		);
		report = JSON.parse(readFileSync(list, "utf8"));
	} finally {
		rmSync(folder, { force: true, recursive: true });
	}
	if (
		typeof report !== "object" ||
		report === null ||
		!("suites" in report) ||
		!("errors" in report)
	) {
		throw new Error("Playwright listed no tests.");
	}
	if (!Array.isArray(report.errors) || report.errors.length > 0) {
		throw new Error(
			`Playwright couldn't list the tests: ${JSON.stringify(report.errors)}`,
		);
	}
	return new Set(siteProjectsIn(report.suites));
}

/**
 * The screen width of each project that runs the billing spec, as
 * playwright.config.ts sets it: its device's, or the width it gives
 * instead. Playwright's list names each test's project, so no two
 * projects may share a name, or one it leaves out could count for one it
 * runs.
 */
function projectWidths() {
	const projects = config.projects ?? [];
	const names = projects.map(({ name }) => name ?? "");
	const shared = names.filter((name, at) => names.indexOf(name) !== at);
	if (shared.length > 0) {
		throw new Error(
			`Playwright projects share a name (${shared.map((name) => JSON.stringify(name)).join(", ")}), so this test can't tell which of them run the billing spec. Give each its own.`,
		);
	}
	const running = projectsRunningBilling();
	return projects
		.filter(({ name }) => running.has(name ?? ""))
		.map((project) => project.use?.viewport?.width ?? Number.NaN);
}

/** The screen sizes the theme names: Tailwind's, and any the site adds. */
function themeBreakpoints() {
	return new Map([
		...themeSizes(read("node_modules/tailwindcss/theme.css"), "breakpoint"),
		...themeSizes(read("src/index.css"), "breakpoint"),
	]);
}

/**
 * Every string a source file writes, class lists among them, read with
 * TypeScript's own parser, so a class named in a comment doesn't count.
 */
function stringsIn(file: string) {
	const source = ts.createSourceFile(
		file,
		read(file),
		ts.ScriptTarget.Latest,
		false,
		file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
	);
	const strings: string[] = [];
	const visit = (node: ts.Node) => {
		if (
			ts.isStringLiteral(node) ||
			ts.isNoSubstitutionTemplateLiteral(node) ||
			ts.isTemplateHead(node) ||
			ts.isTemplateMiddle(node) ||
			ts.isTemplateTail(node)
		) {
			strings.push(node.text);
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	return strings;
}

/**
 * The screen widths at which the site's classes change, in pixels: md:,
 * max-md: and min-md: at 768, min-[900px]: at 900, and a size the site's
 * theme adds, by its name. A size this can't read, like
 * min-[calc(48rem+132px)]:, is listed apart, so it can't slip past. The
 * tests' own fixtures don't count.
 */
function breakpointsUsed() {
	const named = themeBreakpoints();
	const widths = new Set<number>();
	const unreadable = new Set<string>();
	const files = globSync("src/**/*.{ts,tsx}", {
		cwd: new URL("../..", import.meta.url).pathname,
	}).filter(
		// As Tailwind reads them (src/index.css): not the tests or the
		// build's checks.
		(file) =>
			!file.startsWith("src/tests/") &&
			!file.startsWith("src/prerender/"),
	);
	for (const file of files) {
		for (const token of stringsIn(file).flatMap((text) =>
			text.split(/\s+/u),
		)) {
			// Split as Tailwind splits a class, so a colon inside brackets, or
			// after a backslash, doesn't start a variant.
			for (const variant of classParts(token).slice(0, -1)) {
				const [, bound, size = ""] =
					/^(?:(min|max)-)?(.+)$/u.exec(variant) ?? [];
				// A screen's arbitrary size needs min- or max-, as in
				// min-[900px]; one without, like [&>p], is no size.
				const arbitrary =
					bound === undefined
						? undefined
						: /^\[(.+)\]$/u.exec(size)?.[1];
				const plain =
					arbitrary === undefined
						? undefined
						: /^[\d.]+(?:px|rem|em)$/u.exec(arbitrary)?.[0];
				if (arbitrary !== undefined && plain === undefined) {
					unreadable.add(variant);
				}
				const length =
					arbitrary === undefined ? named.get(size) : plain;
				if (length !== undefined) {
					widths.add(pixels(length));
				}
			}
		}
	}
	return {
		edges: [...widths].toSorted((a, b) => a - b),
		unreadable: [...unreadable],
	};
}

// The browser tests read each page at their projects' widths
// (playwright.config.ts). Between two of the site's breakpoints the page
// lays out the same at every width, so one width in each range reads every
// layout the site has. A new breakpoint needs a project in its range.
test("each range between the site's breakpoints has a browser test width", () => {
	const widths = projectWidths();
	expect(widths, "every project has a screen width").not.toContain(
		Number.NaN,
	);
	const { edges, unreadable } = breakpointsUsed();
	expect(
		unreadable,
		"sizes this test can't read: write them as px, rem or em",
	).toEqual([]);
	expect(edges).toContain(768);
	expect(
		rangesWithout(widths, edges),
		"ranges of screen widths no browser test reads",
	).toEqual([]);
}, 60_000);
