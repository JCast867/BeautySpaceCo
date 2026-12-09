import { createBuilder } from "vite";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
	vi.restoreAllMocks();
});

test("both bundles get the footer's year from one reading of the clock", async () => {
	// A clock that's a year later each time it's read, like a build that
	// runs past New Year's midnight: two readings would give the browser a
	// different year than the pages the build wrote.
	let year = 2026;
	vi.spyOn(Date.prototype, "getFullYear").mockImplementation(() => year++);

	// What `vite build` sets up before it makes the bundles.
	const { environments } = await createBuilder({ logLevel: "silent" }, null);

	expect(Object.keys(environments)).toEqual(["client", "ssr"]);
	expect(environments["ssr"]?.config.define?.["__BUILD_YEAR__"]).toBe(
		environments["client"]?.config.define?.["__BUILD_YEAR__"],
	);
});
