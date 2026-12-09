// Equal billing: wherever both studios appear, Bare Skin Co comes first.
// src/tests/equalBilling.test.mts checks the HTML the build writes, hidden
// menus and the head included. src/tests/a11y/billing.spec.mts checks what
// browsers show and what they announce, with the names they compute.

/**
 * The studios' names: in any case, as copy set in capitals spells them,
 * with any spaces, or none, between a name's words, and as whole words, so
 * "bare skin comfort" or an address like thebareskinco isn't one.
 */
export const studioNames = /\bBare\s*Skin\s*Co\b|\bCherry\s*Glow\s*Studio\b/giu;

/** The studios a text names, in order. */
export function namesIn(said: string) {
	return Array.from(said.matchAll(studioNames), ([name]) =>
		name.toLowerCase().startsWith("bare")
			? "Bare Skin Co"
			: "Cherry Glow Studio",
	);
}

/** Whether a text names both studios, Cherry Glow Studio first. */
export function namesCherryGlowFirst(said: string) {
	const names = namesIn(said);
	return new Set(names).size > 1 && names[0] !== "Bare Skin Co";
}

/**
 * The sentences in a text that name both studios, Cherry Glow Studio
 * first. Sentences are found line by line, the way the page's language
 * splits them (Intl.Segmenter), so a closing quote or a line break counts.
 */
export function reversedSentences(said: string, language: string) {
	const sentences = new Intl.Segmenter(language, { granularity: "sentence" });
	return said
		.split("\n")
		.flatMap((line) =>
			Array.from(sentences.segment(line), ({ segment }) => segment),
		)
		.filter((sentence) => namesCherryGlowFirst(sentence));
}

/**
 * What a screen reader announces from an accessibility outline, as
 * Playwright writes it: its nodes, without the rows it adds about them,
 * like a link's address (- /url: …), which no one hears.
 */
export function announced(outline: string) {
	return outline
		.split("\n")
		.filter((line) => !line.trimStart().startsWith("- /"))
		.join("\n");
}

/** How deep a line of an accessibility outline sits: its indent. */
function depth(line: string) {
	return line.length - line.trimStart().length;
}

/**
 * The nodes of an accessibility outline (a node a line, what it holds
 * indented below it) that name both studios, Cherry Glow Studio first,
 * counting everything they hold: a list, a card or a group read in the
 * order a screen reader announces it, with the names the browser computes,
 * from aria-label, alt text or title. Addresses don't count.
 */
export function reversedNodes(outline: string) {
	const lines = announced(outline).split("\n");
	return lines.flatMap((line, at) => {
		let end = at + 1;
		while (end < lines.length && depth(lines[end] ?? "") > depth(line)) {
			end += 1;
		}
		return namesCherryGlowFirst(lines.slice(at, end).join("\n"))
			? [line.trim()]
			: [];
	});
}
