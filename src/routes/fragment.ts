/**
 * The ids an address's fragment can name, in the order a browser tries
 * them, as the HTML standard has it: as written, then percent-decoded and
 * read as UTF-8. So #%73ervices finds #services. An escape that isn't one,
 * like the %ZZ in #a%ZZ, stays as written, and bytes that aren't UTF-8,
 * like #%E9, read as U+FFFD, the replacement character.
 */
export function fragmentIds(hash: string) {
	const written = hash.startsWith("#") ? hash.slice(1) : hash;
	if (written === "") {
		return [];
	}
	const decoded = percentDecoded(written);
	return decoded === written ? [written] : [written, decoded];
}

/** A text percent-decoded as the URL standard does it, its bytes then read as UTF-8, a byte order mark kept. */
function percentDecoded(text: string) {
	const bytes = new TextEncoder().encode(text);
	const decoded: number[] = [];
	for (let at = 0; at < bytes.length; at += 1) {
		const byte = bytes[at] ?? 0;
		const escaped = String.fromCodePoint(
			bytes[at + 1] ?? 0,
			bytes[at + 2] ?? 0,
		);
		if (byte === 0x25 && /^[\da-f]{2}$/iu.test(escaped)) {
			decoded.push(Number.parseInt(escaped, 16));
			at += 2;
		} else {
			decoded.push(byte);
		}
	}
	return new TextDecoder("utf-8", { ignoreBOM: true }).decode(
		new Uint8Array(decoded),
	);
}

/**
 * The element an address's fragment names on the page, as the browser
 * finds it, if any: the first with the id as written, or else decoded.
 * The site names its sections by id, never with <a name>, which browsers
 * also look for.
 */
export function fragmentTarget(hash: string) {
	for (const id of fragmentIds(hash)) {
		const element = document.getElementById(id);
		if (element !== null) {
			return element;
		}
	}
	return null;
}
