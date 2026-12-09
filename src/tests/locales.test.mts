import { expect, test } from "vitest";

import en from "../locales/en.json";
import es from "../locales/es.json";

/** Every key's full path, like navigation.languageName. Lists count as one value. */
function keyPaths(value: unknown, prefix = ""): string[] {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return [prefix];
	}
	return Object.entries(value).flatMap(([key, child]) =>
		keyPaths(child, prefix === "" ? key : `${prefix}.${key}`),
	);
}

// TypeScript checks that Spanish has every English key, but not the other
// way round, so a key added only to es.json would go unnoticed.
test("both languages have exactly the same keys", () => {
	expect(keyPaths(es).toSorted()).toEqual(keyPaths(en).toSorted());
});
