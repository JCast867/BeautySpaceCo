/**
 * An address as Netlify reads it: escapes of letters, digits and - . _ ~
 * decoded (others, like %2F, stay as they are) and repeated slashes
 * folded, so /e%73//bare-skin is /es/bare-skin. The browser starts the app
 * at an address read this way (startAddress), and the preview answers
 * like Netlify with it (scripts/netlifyPreview.mts).
 */
export function netlifyPath(pathname: string) {
	return decodeUnreserved(pathname).replaceAll(/\/{2,}/gu, "/");
}

/** Decodes escapes of letters, digits and - . _ ~, as Netlify does. Others, like %2F, stay as they are. */
export function decodeUnreserved(text: string) {
	return text.replaceAll(/%([\da-f]{2})/giu, (escape, hex: string) => {
		const character = String.fromCodePoint(Number.parseInt(hex, 16));
		return /^[\w.~-]$/u.test(character) ? character : escape;
	});
}
