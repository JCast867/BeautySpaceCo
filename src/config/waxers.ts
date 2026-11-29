import bareSkinSmall from "../assets/bare-skin-480.webp";
import bareSkinMedium from "../assets/bare-skin-720.webp";
import bareSkinLarge from "../assets/bare-skin-960.webp";
import cherryGlowSmall from "../assets/cherry-glow-480.webp";
import cherryGlowMedium from "../assets/cherry-glow-720.webp";
import cherryGlowLarge from "../assets/cherry-glow-960.webp";
import type { Language } from "../locales/language.ts";
import { homePaths } from "../locales/language.ts";
import { bookingLink, socialLinks } from "./site.ts";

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
	booking: string;
	profiles: (typeof socialLinks)[WaxerKey];
};

/**
 * Both estheticians. Their pages share one template, so another waxer only
 * needs an entry here, her copy in the locale files, and her page's rules
 * in netlify.toml and public/sitemap.xml.
 */
export const waxers: Record<WaxerKey, Waxer> = {
	bareSkinCo: {
		slug: "bare-skin",
		name: "Giselle",
		studio: "Bare Skin Co",
		font: "font-birthstone",
		photo: {
			small: bareSkinSmall,
			medium: bareSkinMedium,
			large: bareSkinLarge,
		},
		tone: "espresso",
		framed: false,
		// Replace with her own booking page when it is ready.
		booking: bookingLink,
		profiles: socialLinks.bareSkinCo,
	},
	cherryGlowStudio: {
		slug: "cherry-glow",
		name: "Estefania",
		studio: "Cherry Glow Studio",
		font: "font-doulaise",
		photo: {
			small: cherryGlowSmall,
			medium: cherryGlowMedium,
			large: cherryGlowLarge,
		},
		tone: "cream",
		framed: true,
		// Replace with her own booking page when it is ready.
		booking: bookingLink,
		profiles: socialLinks.cherryGlowStudio,
	},
};

/** The order the site lists them in everywhere: Bare Skin Co, then Cherry Glow Studio. */
export const waxerKeys: readonly WaxerKey[] = [
	"bareSkinCo",
	"cherryGlowStudio",
];

const languages: readonly Language[] = ["en", "es"];

/** Her page in a language: /cherry-glow in English, /es/cherry-glow in Spanish. */
export function waxerPath(key: WaxerKey, language: Language) {
	const home = homePaths[language];
	return `${home === "/" ? "" : home}/${waxers[key].slug}`;
}

/** Whose page an address is, if it's one of the waxers' pages. */
export function waxerAt(pathname: string): WaxerKey | undefined {
	// The router ignores case and a trailing slash, so this does too.
	const path = pathname.toLowerCase().replace(/(.)\/+$/u, "$1");
	return waxerKeys.find((key) =>
		languages.some((language) => waxerPath(key, language) === path),
	);
}
