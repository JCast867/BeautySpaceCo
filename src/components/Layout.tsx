import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
	NavigationType,
	Outlet,
	useLocation,
	useNavigationType,
} from "react-router";

import { useLanguage } from "../locales/language.ts";
import { fragmentTarget } from "../routes/fragment.ts";
import { Footer } from "./Footer.tsx";
import { Header } from "./Header.tsx";

export function Layout() {
	const language = useLanguage();
	const main = useRef<HTMLElement>(null);
	useEffect(() => {
		document.documentElement.lang = language;
	}, [language]);
	useNewPage(main);
	return (
		<>
			<Header />

			<main ref={main}>
				<Outlet />
			</main>

			<Footer />
		</>
	);
}

/**
 * A link the router follows, like a waxer's card or the wordmark, changes
 * the page without loading one. The browser would leave it scrolled as far
 * down as the last page was, and the keyboard on the link, often down in
 * the footer, where the next Tab would scroll back to. So it opens as a
 * page that loads does: at the top, or at the section its address names,
 * with the next Tab going on from there.
 *
 * Everything else stays the browser's, which gets it right: the first
 * page, Back and Forward, which return to where the visitor was, and the
 * header's section links, plain links within the page. React Router's
 * <ScrollRestoration> takes those over too, and it files each place under
 * a key that only the history entries it makes have: a page's first
 * entry, its section links and every page load share one. With it, Back
 * from a section link to the top stayed at the section, and the language
 * link opened the other page as far down as this one was.
 */
function useNewPage(main: RefObject<HTMLElement | null>) {
	const location = useLocation();
	const navigationType = useNavigationType();
	useLayoutEffect(() => {
		if (navigationType === NavigationType.Pop) {
			return;
		}
		const section = fragmentTarget(location.hash);
		if (section === null) {
			window.scrollTo(0, 0);
		} else {
			section.scrollIntoView();
		}
	}, [location, navigationType]);
	// An effect, which runs after the mobile menu's cleanup has lifted the
	// lock that keeps the page from taking focus while the menu is open.
	useEffect(() => {
		const start =
			navigationType === NavigationType.Pop
				? null
				: (fragmentTarget(location.hash) ?? main.current);
		if (start !== null) {
			focusInPlace(start);
		}
	}, [location, navigationType, main]);
}

/**
 * Moves the keyboard to the page's content, or one of its sections, where
 * it doesn't scroll. Neither is a control, so it takes focus without a
 * ring, and only until the keyboard or a pointer moves on. A press inside
 * it lets go first, before the browser handles the press: Chromium would
 * otherwise keep the focus there, and the next Tab would go back to the
 * first link of the page, not on from where the press was. Switching to
 * another window and back keeps it, as the browser gives the focus back.
 */
function focusInPlace(element: HTMLElement) {
	if (element.hasAttribute("tabindex")) {
		element.focus({ preventScroll: true });
		return;
	}
	const release = () => {
		element.removeEventListener("blur", onBlur);
		element.removeEventListener("pointerdown", release, true);
		element.removeAttribute("tabindex");
		element.style.removeProperty("outline");
	};
	function onBlur() {
		if (document.hasFocus()) {
			release();
		}
	}
	element.tabIndex = -1;
	element.style.outline = "none";
	element.addEventListener("blur", onBlur);
	element.addEventListener("pointerdown", release, true);
	element.focus({ preventScroll: true });
	if (document.activeElement !== element) {
		release();
	}
}
