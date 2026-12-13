import { useAlternate } from "../locales/alternates.ts";
import { translations } from "../locales/language.ts";

type LanguageLinkProps = {
	className: string;
	onClick?: () => void;
	/**
	 * Words of its own, in the other language too, like the footer's "Se
	 * habla español". Without them it shows that language's name.
	 */
	children?: string;
};

/**
 * This page in the other language, named in that language: "Español" on
 * English pages, "English" on Spanish ones, with its own `lang` so screen
 * readers say it right. It loads the page in full rather than redrawing
 * this one, so the new page has its language from the very first byte.
 *
 * The script in index.html remembers the choice when the page in the other
 * language opens from one of these, however it's opened: a click, a key, a
 * new tab or window, or the link's own menu in Chrome and Firefox. It tells
 * by the page the visitor came from, which is in the other language only
 * after one of these, so no other link on the site may lead to the other
 * language. The build tells these links by their data-language-link
 * marker, not by hreflang, which any link may carry. Safari's link menu, and a link dragged to the tab bar, open it
 * without saying where it came from, so that isn't remembered, and with
 * the other language saved, / opened that way switches to it.
 */
export function LanguageLink({
	className,
	onClick,
	children,
}: LanguageLinkProps) {
	const { language, path } = useAlternate();
	return (
		<a
			href={path}
			hrefLang={language}
			lang={language}
			data-language-link=""
			onClick={onClick}
			className={className}
		>
			{children ?? translations[language].navigation.languageName}
		</a>
	);
}
