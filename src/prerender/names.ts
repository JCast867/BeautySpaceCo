// How the checks match a person's or studio's name in text: shared by the
// build's check (html.ts), the unit tests and the browser tests, so it
// imports nothing, images included.

/** Text without accents, so Estefanía reads as Estefania. */
export function withoutAccents(text: string) {
	return text.normalize("NFD").replaceAll(/\p{M}/gu, "");
}

/**
 * A name, matched in any case and with any spaces, or none, between its
 * words: markup taken out of Cherry <b>Glow</b> Studio can leave either,
 * and copy set in capitals still names her. Only as a whole name, so
 * "bare skin comfortable" and "bare skin co-owner" don't name Bare Skin Co.
 */
export function namePattern(name: string) {
	const words = name
		.split(" ")
		.map((word) => word.replaceAll(/[$()*+.?[\\\]^{|}]/gu, "\\$&"));
	return new RegExp(
		`(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}]-)${words.join("\\s*")}(?![\\p{L}\\p{N}]|-[\\p{L}\\p{N}])`,
		"iu",
	);
}
