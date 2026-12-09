import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, useLocation, useMatch } from "react-router";

import { waxerAt, waxers } from "../config/waxers.ts";
import { homePaths, translations, useLanguage } from "../locales/language.ts";
import { getNavigation } from "../locales/navigation.ts";
import { BookChooser } from "./BookChooser.tsx";
import { DesktopLinks } from "./DesktopLinks.tsx";
import { LanguageLink } from "./LanguageLink.tsx";
import { MenuButton, MobileMenu } from "./MobileMenu.tsx";
import { ProfileLinks } from "./ProfileLinks.tsx";
import { RisingFill } from "./RisingFill.tsx";
import { SocialMenu } from "./SocialMenu.tsx";
import { studios } from "./socials.ts";

export function Header() {
	const language = useLanguage();
	const text = translations[language];
	const isHome = useMatch(homePaths[language]) !== null;
	const links = getNavigation(language, isHome);
	const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
	const hasScrolled = useHasScrolled();
	const headerRef = useRef<HTMLElement>(null);
	const menuButtonRef = useRef<HTMLButtonElement>(null);

	// Back/forward navigation doesn't go through the menu's links, so any
	// location change closes the menu as well.
	const location = useLocation();
	const [prevLocation, setPrevLocation] = useState(location);
	if (location !== prevLocation) {
		setPrevLocation(location);
		setIsMenuOpen(false);
	}

	// On a waxer's own page the header names only her studio, even in its
	// closed menus: they're part of the page's HTML.
	const waxer = waxerAt(location.pathname);

	function closeMenu() {
		setIsMenuOpen(false);
	}

	// While the menu covers the screen, the page underneath stops scrolling
	// and can't take focus. Escape, or widening to desktop, closes the menu.
	useEffect(() => {
		const header = headerRef.current;
		if (!isMenuOpen || header === null) {
			return undefined;
		}

		const page = [...(header.parentElement?.children ?? [])].filter(
			(element): element is HTMLElement =>
				element instanceof HTMLElement && element !== header,
		);
		for (const element of page) {
			element.inert = true;
		}
		document.documentElement.style.overflow = "hidden";

		function closeOnEscape(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setIsMenuOpen(false);
				menuButtonRef.current?.focus();
			}
		}

		const desktop = window.matchMedia("(min-width: 48rem)");
		function closeOnDesktop(event: MediaQueryListEvent) {
			if (event.matches) {
				setIsMenuOpen(false);
			}
		}

		document.addEventListener("keydown", closeOnEscape);
		desktop.addEventListener("change", closeOnDesktop);
		return () => {
			for (const element of page) {
				element.inert = false;
			}
			document.documentElement.style.overflow = "";
			document.removeEventListener("keydown", closeOnEscape);
			desktop.removeEventListener("change", closeOnDesktop);
		};
	}, [isMenuOpen]);

	return (
		<>
			<header
				ref={headerRef}
				className="fixed inset-x-0 top-0 z-50 text-espresso"
			>
				<div
					className={`relative z-10 border-b backdrop-blur-xl transition-[background-color,border-color] duration-500 ease-glide ${
						hasScrolled && !isMenuOpen
							? "border-espresso/10 bg-primary/85"
							: "border-transparent bg-primary"
					}`}
				>
					{/* condenses once the page scrolls */}
					<div
						className={`mx-auto grid max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-5 transition-[height] duration-500 ease-glide motion-reduce:transition-none sm:px-8 lg:px-16 ${
							hasScrolled
								? "h-16 md:h-18 lg:h-20"
								: "h-18 md:h-24 lg:h-28"
						}`}
					>
						<div className="flex items-center">
							<MenuButton
								ref={menuButtonRef}
								isOpen={isMenuOpen}
								onToggle={() => setIsMenuOpen((open) => !open)}
							/>
							<nav
								aria-label={text.navigation.mainLabel}
								className="-ml-3 hidden md:block lg:-ml-4"
							>
								<DesktopLinks links={links} />
							</nav>
						</div>

						{/*
						 * Always one line at normal text settings. If the bar runs
						 * out of room (someone widens the letter spacing), the
						 * wordmark wraps onto two centered lines instead of pushing
						 * the Book button off the screen.
						 */}
						<Link
							to={homePaths[language]}
							onClick={closeMenu}
							className={`rounded-sm text-center font-didone text-[clamp(1.125rem,5.6vw,1.375rem)] leading-none tracking-[0.02em] transition-[scale] duration-500 ease-glide focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-espresso motion-reduce:transition-none md:text-3xl lg:text-4xl ${
								hasScrolled ? "md:scale-80" : ""
							}`}
						>
							Beauty Space Co
						</Link>

						{/*
						 * The social icons wait for the widest screens: from
						 * tablet width up to there, the language link takes
						 * their room. The footer always has them.
						 */}
						<div className="flex items-center justify-end gap-2 lg:gap-4">
							{waxer === undefined ? (
								<SocialMenu
									placement="header"
									className="max-xl:hidden"
								/>
							) : (
								<ProfileLinks
									waxer={waxer}
									look="header"
									className="max-xl:hidden"
								/>
							)}
							<LanguageLink className="rounded-sm p-2 font-didone text-[1.0625rem] whitespace-nowrap underline decoration-transparent decoration-1 underline-offset-8 transition-colors duration-300 ease-glide hover:decoration-espresso focus-visible:outline-2 focus-visible:outline-espresso motion-reduce:transition-none max-md:hidden" />
							{waxer === undefined ? (
								<BookChooser look="header" onOpen={closeMenu}>
									<BookLabel />
								</BookChooser>
							) : (
								<BookLink href={waxers[waxer].booking} />
							)}
						</div>
					</div>
				</div>

				<MobileMenu
					links={links}
					studios={
						waxer === undefined
							? studios
							: studios.filter((studio) => studio.waxer === waxer)
					}
					isOpen={isMenuOpen}
					onNavigate={closeMenu}
				/>
			</header>

			{/* holds the header's full height, so shrinking it never moves the page */}
			<div aria-hidden="true" className="h-18 md:h-24 lg:h-28" />
		</>
	);
}

function subscribeToScroll(onScroll: () => void) {
	window.addEventListener("scroll", onScroll, { passive: true });
	return () => {
		window.removeEventListener("scroll", onScroll);
	};
}

/** Whether the page has moved away from the very top. */
function useHasScrolled() {
	return useSyncExternalStore(
		subscribeToScroll,
		() => window.scrollY > 8,
		() => false,
	);
}

/**
 * Outlined at rest; on hover the fill rises up into it. The outline is an
 * inset ring rather than a border so the fill can cover it without a seam.
 * The pill has a fixed height, so its label never wraps; the wordmark
 * gives up room instead. On a waxer's page it books with her directly; on
 * the shared pages the same pill opens the two-studio card instead.
 */
function BookLink({ href }: { href: string }) {
	return (
		<a
			href={href}
			className="group/fill relative isolate flex h-9 items-center overflow-hidden rounded-full px-4 font-didone text-[0.9375rem] leading-none whitespace-nowrap inset-ring inset-ring-espresso transition-colors duration-500 ease-glide hover:text-primary focus-visible:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-espresso md:h-10 md:px-5 md:text-base"
		>
			<RisingFill />
			<BookLabel />
		</a>
	);
}

/** "Book" on the narrowest phones, "Book now" from there up. */
function BookLabel() {
	const text = translations[useLanguage()].navigation;
	return (
		<>
			<span className="sm:hidden">{text.bookShort}</span>
			<span className="hidden sm:inline">{text.bookFull}</span>
		</>
	);
}
