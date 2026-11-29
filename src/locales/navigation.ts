import type { Language } from "./language.ts";
import { homePaths, translations } from "./language.ts";

export type Navigation = {
	label: string;
	to: string;
};

/**
 * The header's links. On the home page they scroll to its sections; on any
 * other page, like a waxer's own, they lead back to those sections.
 */
export function getNavigation(
	language: Language,
	isHome = true,
): readonly Navigation[] {
	const text = translations[language].navigation;
	const home = isHome ? "" : homePaths[language];
	return [
		{ label: text.home, to: isHome ? "#" : home },
		{ label: text.services, to: `${home}#services` },
		{ label: text.about, to: `${home}#about` },
	];
}
