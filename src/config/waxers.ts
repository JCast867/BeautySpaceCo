import { matchPath } from "react-router";

import bareSkinSmall from "../assets/bare-skin-480.webp";
import bareSkinMedium from "../assets/bare-skin-720.webp";
import bareSkinLarge from "../assets/bare-skin-960.webp";
import cherryGlowSmall from "../assets/cherry-glow-480.webp";
import cherryGlowMedium from "../assets/cherry-glow-720.webp";
import cherryGlowLarge from "../assets/cherry-glow-960.webp";
import shareBareSkin from "../assets/share-bare-skin.jpg";
import shareCherryGlow from "../assets/share-cherry-glow.jpg";
import type { Language } from "../locales/language.ts";
import { homePaths, languages } from "../locales/language.ts";
import { bookingLinks, socialLinks, studioNames } from "./site.ts";

export type WaxerKey = keyof typeof socialLinks;

type Waxer = {
	/** Her page's address after / or /es/, like cherry-glow. */
	slug: string;
	name: string;
	studio: string;
	/** Her studio's signature script, for its name and her signature. */
	font: string;
	/** Her portrait from the shoot, 5:7, at 480, 720 and 960 pixels wide. */
	photo: { small: string; medium: string; large: string };
	/**
	 * Her page takes the color of the suit she wore for the shoot, and ends
	 * with a band in the other color.
	 */
	tone: "cream" | "espresso";
	/** Whether her photo gets the soft, faded brown frame. */
	framed: boolean;
	/** Her Square booking site. */
	booking: string;
	/** Her link-preview image, 1200 by 630 (scripts/shareImages.mts). */
	shareImage: string;
	profiles: (typeof socialLinks)[WaxerKey];
};

/**
 * Both estheticians. Their pages share one template, so another waxer
 * needs:
 * - an entry here, and her key in `waxerKeys`;
 * - her `socialLinks` entry in src/config/site.ts (her key comes from
 *   there), her `bookingLinks` entry, and her `studioNames` entry: her
 *   studio's name and its short forms, and her own name;
 * - her copy in the locale files;
 * - her studio in llms.txt's summary, Studios and Booking lines in
 *   src/prerender/siteFiles.ts, which name each studio;
 * - a link-preview image (scripts/shareImages.mts);
 * - her studio's script, if it's a new one: its family in index.html's
 *   Google Fonts link and a `--font-*` token in src/index.css;
 * - her page's rules in netlify.toml.
 * The build writes her pages and lists them in the sitemap.
 */
export const waxers: Record<WaxerKey, Waxer> = {
	bareSkinCo: {
		slug: "bare-skin",
		name: studioNames.bareSkinCo.waxer,
		studio: studioNames.bareSkinCo.studio,
		font: "font-birthstone",
		photo: {
			small: bareSkinSmall,
			medium: bareSkinMedium,
			large: bareSkinLarge,
		},
		tone: "espresso",
		framed: false,
		booking: bookingLinks.bareSkinCo,
		shareImage: shareBareSkin,
		profiles: socialLinks.bareSkinCo,
	},
	cherryGlowStudio: {
		slug: "cherry-glow",
		name: studioNames.cherryGlowStudio.waxer,
		studio: studioNames.cherryGlowStudio.studio,
		font: "font-doulaise",
		photo: {
			small: cherryGlowSmall,
			medium: cherryGlowMedium,
			large: cherryGlowLarge,
		},
		tone: "cream",
		framed: true,
		booking: bookingLinks.cherryGlowStudio,
		shareImage: shareCherryGlow,
		profiles: socialLinks.cherryGlowStudio,
	},
};

/** The order the site lists them in everywhere: Bare Skin Co, then Cherry Glow Studio. */
export const waxerKeys: readonly WaxerKey[] = [
	"bareSkinCo",
	"cherryGlowStudio",
];

/** Her page in a language: /cherry-glow in English, /es/cherry-glow in Spanish. */
export function waxerPath(key: WaxerKey, language: Language) {
	const home = homePaths[language];
	return `${home === "/" ? "" : home}/${waxers[key].slug}`;
}

/** Whose page an address is, if it's one of the waxers' pages. */
export function waxerAt(pathname: string): WaxerKey | undefined {
	// Matched the way the router matches, so the two always agree: escapes
	// like %2D read as the characters they stand for, a trailing slash is
	// ignored, and so is case, but only for A to Z.
	const path = decodePath(pathname);
	return waxerKeys.find((key) =>
		languages.some(
			(language) => matchPath(waxerPath(key, language), path) !== null,
		),
	);
}

/** Decodes an address the way React Router does, one segment at a time. */
function decodePath(pathname: string) {
	try {
		return pathname
			.split("/")
			.map((segment) =>
				decodeURIComponent(segment).replaceAll("/", "%2F"),
			)
			.join("/");
	} catch {
		// A malformed escape: the router leaves the address as it is too.
		return pathname;
	}
}
