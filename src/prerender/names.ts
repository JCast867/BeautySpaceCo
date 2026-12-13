// How the checks match a person's or studio's name in text: shared by the
// build's check (html.ts), the unit tests and the browser tests. It
// imports only src/config/site.ts, which imports nothing, so no image
// comes along: Playwright can't load one.

import { studioNames } from "../config/site.ts";

/** A studio, by its key, like bareSkinCo. */
export type StudioKey = keyof typeof studioNames;

/** Every studio, in the site's order: Bare Skin Co, then Cherry Glow Studio. */
const studioKeys = Object.keys(studioNames).filter(
	(key): key is StudioKey => key in studioNames,
);

/** Text without accents, so Estefanía reads as Estefania. */
export function withoutAccents(text: string) {
	return text.normalize("NFD").replaceAll(/\p{M}/gu, "");
}

/**
 * Everyday words that start with co-, in English and Spanish, which a
 * final "Co" can start: co-owner, co-founder, co-op, co-propietaria. The
 * hyphen may be a plain one, a Unicode hyphen or a non-breaking one.
 * Accents may be gone, as the checks compare text without them. Text that
 * means the studio before such a word is read as the co- word instead, so
 * "Bare Skin Co-hosted brow demo" doesn't name Bare Skin Co: where the
 * studio is the subject, write it out, as in "a brow demo hosted by Bare
 * Skin Co".
 */
const coWords = [
	"authors?",
	"autor(?:a|es|as)?",
	"chairs?",
	"creators?",
	"directors?",
	"due[nñ][ao]s?",
	"founders?",
	"founded",
	"fundador(?:a|es|as)?",
	"hosts?",
	"hosted",
	"leads?",
	"managers?",
	"ops?",
	"operative",
	"organizers?",
	"owners?",
	"owned",
	"ownership",
	"parents?",
	"pilots?",
	"propietari[ao]s?",
	"signers?",
	"stars?",
	"workers?",
	"working",
].join("|");

/**
 * A name as a pattern's source: in any case and with any spaces, or none,
 * between its words (markup taken out of Cherry <b>Glow</b> Studio can
 * leave either, and copy set in capitals still names her), and only as a
 * whole name, so "bare skin comfortable" isn't Bare Skin Co. A final "Co"
 * joined by a hyphen to an everyday co- word, as in co-owner, is that
 * word, so "bare skin Co-owner" isn't Bare Skin Co either. Any other
 * hyphen keeps the name: "Bare Skin Co-approved" and "Cherry
 * Glow-inspired" name their studios.
 */
function nameSource(name: string) {
	const words = name
		.split(" ")
		.map((word) => word.replaceAll(/[$()*+.?[\\\]^{|}]/gu, "\\$&"));
	const coWord = /^co$/iu.test(words.at(-1) ?? "")
		? `|[-\\u2010\\u2011](?:${coWords})(?![\\p{L}\\p{N}])`
		: "";
	return `(?<![\\p{L}\\p{N}])${words.join("\\s*")}(?![\\p{L}\\p{N}]${coWord})`;
}

/** A name in text, matched as nameSource describes. */
export function namePattern(name: string) {
	return new RegExp(nameSource(name), "iu");
}

/** A studio's names: its full name, then its short forms. */
export function namesOfStudio(key: StudioKey): readonly string[] {
	return [studioNames[key].studio, ...studioNames[key].shortForms];
}

/**
 * The names a studio's page must never say: each other studio's, short
 * forms included, and each other waxer's.
 */
export function namesOtherThan(key: StudioKey): string[] {
	return studioKeys.flatMap((other) =>
		other === key
			? []
			: namesOfStudio(other).concat(studioNames[other].waxer),
	);
}

/**
 * Finds each studio a text names, in order, by any of its names: a match's
 * named group, by its key, tells which studio. A full name is tried before
 * its short forms, so Cherry Glow Studio counts once.
 */
export function studioPattern() {
	return new RegExp(
		studioKeys
			.map(
				(key) =>
					`(?<${key}>${namesOfStudio(key)
						.toSorted((a, b) => b.length - a.length)
						.map((name) => nameSource(name))
						.join("|")})`,
			)
			.join("|"),
		"giu",
	);
}

/** The studio a match of studioPattern names. */
export function studioMatched(match: RegExpMatchArray) {
	return studioKeys.find((key) => match.groups?.[key] !== undefined);
}
