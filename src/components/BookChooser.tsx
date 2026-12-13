import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

import { waxerKeys, waxers } from "../config/waxers.ts";
import { translations, useLanguage } from "../locales/language.ts";
import { card } from "./cards.ts";
import { ArrowIcon } from "./Icons.tsx";
import { RisingFill } from "./RisingFill.tsx";

const marker = "list-none [&::-webkit-details-marker]:hidden";

/** Each Book button keeps the look it had as a link. */
const looks = {
	// The header's outlined pill. Below the desktop header, the card hangs
	// from the bar's right edge, inside the page margins.
	header: {
		root: "md:relative",
		summary: `group/fill relative isolate flex h-9 cursor-pointer items-center overflow-hidden rounded-full px-4 font-didone text-[0.9375rem] leading-none whitespace-nowrap inset-ring inset-ring-espresso transition-colors duration-500 ease-glide group-open/chooser:text-primary hover:text-primary focus-visible:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-espresso md:h-10 md:px-5 md:text-base ${marker}`,
		card: "top-full right-5 mt-3 sm:right-8 md:right-0",
	},
	// The hero's solid call to action. Its arrow nudges like the link's did.
	hero: {
		root: "relative mt-7 w-fit",
		summary: `group/booking inline-flex min-h-14 cursor-pointer items-center justify-center gap-5 bg-primary px-9 py-4 text-sm font-semibold tracking-[0.2em] text-espresso uppercase transition-colors duration-200 ease-out group-open/chooser:bg-white hover:bg-white focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary active:bg-white motion-reduce:transition-none ${marker}`,
		card: "top-full left-0 mt-3",
	},
	// The not-found page's underlined link. The card hangs from the row of
	// links around it, so it stays on screen when the row wraps.
	inline: {
		root: "",
		summary: `cursor-pointer rounded-sm py-2 font-didone text-lg underline decoration-espresso/35 decoration-1 underline-offset-8 transition-colors duration-300 ease-glide group-open/chooser:decoration-espresso hover:decoration-espresso focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-espresso motion-reduce:transition-none ${marker}`,
		card: "top-full left-0 mt-3",
	},
};

type BookChooserProps = {
	look: keyof typeof looks;
	/** Runs as the card opens, so the header can close its menu. */
	onOpen?: () => void;
	/** The button's visible label. */
	children: ReactNode;
};

/**
 * A Book button for the pages both studios share. It opens a small card
 * naming each studio, Bare Skin Co first, each linking to her own Square
 * booking site.
 *
 * It's the browser's own disclosure, `<details>`, so it works as soon as
 * the page appears, even before the app's script has loaded. The browser
 * owns its `open` attribute and React never sets it, so a card opened
 * early stays open while the app starts. Once the app runs, Escape, a
 * click or tap outside, or tabbing away closes it, like the social cards,
 * and so does leaving the page.
 */
export function BookChooser({ look, onOpen, children }: BookChooserProps) {
	const text = translations[useLanguage()].booking;
	const style = looks[look];
	const detailsRef = useRef<HTMLDetailsElement>(null);

	useEffect(() => {
		const found = detailsRef.current;
		if (found === null) {
			return undefined;
		}
		// Hoisted functions below don't see the null check, so keep a typed copy.
		const details: HTMLDetailsElement = found;

		// Each reads the open attribute when its event happens, so a card
		// opened before the app started closes the same way.
		//
		// A press outside counts once it's a click: on a touch screen, a
		// swipe that scrolls starts with the same touch as a tap, but never
		// becomes a click.
		function closeOnOutsidePress(event: MouseEvent) {
			if (
				details.open &&
				event.target instanceof Node &&
				!details.contains(event.target)
			) {
				details.open = false;
			}
		}

		// Only the card that has focus puts it back on its own button. Two
		// can be open, if both were opened before the app started; the
		// other one just closes.
		function closeOnEscape(event: KeyboardEvent) {
			if (details.open && event.key === "Escape") {
				if (
					event.target instanceof Node &&
					details.contains(event.target)
				) {
					details.querySelector("summary")?.focus();
				}
				details.open = false;
			}
		}

		// Tabbing past the card closes it too.
		function closeOnFocusAway(event: FocusEvent) {
			if (
				details.open &&
				event.target instanceof Node &&
				!details.contains(event.target)
			) {
				details.open = false;
			}
		}

		// Following a studio's link in this tab leaves the page, and the card
		// closes as it goes, so it's closed, with focus on its button, if the
		// visitor comes back. The browser decides whether a click, a key held
		// with it or a menu leaves the page; a new tab or window, or a
		// download, doesn't, and the card stays open with focus where it was.
		function closeOnLeaving() {
			if (details.open) {
				if (details.contains(document.activeElement)) {
					details
						.querySelector("summary")
						?.focus({ preventScroll: true });
				}
				details.open = false;
			}
		}

		// Firefox brings a page back from its back/forward cache with focus
		// on the link the visitor followed, inside the closed card, and soon
		// drops it. It goes to the card's button instead, as it did as the
		// page was left.
		function refocusOnReturn(event: PageTransitionEvent) {
			if (event.persisted) {
				requestAnimationFrame(() => {
					const summary = details.querySelector("summary");
					if (
						!details.open &&
						document.activeElement !== summary &&
						details.contains(document.activeElement)
					) {
						summary?.focus({ preventScroll: true });
					}
				});
			}
		}

		document.addEventListener("click", closeOnOutsidePress);
		document.addEventListener("keydown", closeOnEscape);
		document.addEventListener("focusin", closeOnFocusAway);
		window.addEventListener("pagehide", closeOnLeaving);
		window.addEventListener("pageshow", refocusOnReturn);
		return () => {
			document.removeEventListener("click", closeOnOutsidePress);
			document.removeEventListener("keydown", closeOnEscape);
			document.removeEventListener("focusin", closeOnFocusAway);
			window.removeEventListener("pagehide", closeOnLeaving);
			window.removeEventListener("pageshow", refocusOnReturn);
		};
	}, []);

	return (
		<details
			ref={detailsRef}
			// A visitor may open it before the app starts; the attribute the
			// browser adds then is expected.
			suppressHydrationWarning
			onToggle={(event) => {
				if (event.currentTarget.open) {
					onOpen?.();
				}
			}}
			// Closed, its content leaves the page entirely. Browsers only hide
			// a closed <details>'s content (content-visibility: hidden), which
			// keeps the card's styles, so it would unfold once at most (Safari
			// even plays it out while the card is still hidden). Leaving the
			// page instead lets the card unfold on every open.
			className={`group/chooser not-open:details-content:hidden ${style.root}`}
		>
			<summary className={style.summary}>
				{look === "header" && (
					<RisingFill className="group-open/chooser:translate-y-0" />
				)}
				{children}
			</summary>

			{/*
			 * Unfolds downward as it opens, like the header's social cards:
			 * a clip-path only animates from one inset() to another. It is
			 * never wider than the screen: if the script fonts fail to load,
			 * the wider fallback font makes the names wrap instead.
			 */}
			<div
				className={`${card.shell} max-w-[calc(100vw-2.5rem)] transition-[clip-path,opacity] duration-500 ease-glide [clip-path:inset(0_0_0_0)] motion-reduce:transition-none starting:opacity-0 starting:[clip-path:inset(0_0_100%_0)] ${style.card}`}
			>
				<ul role="list">
					{waxerKeys.map((key) => {
						const { studio, font, booking } = waxers[key];
						return (
							<li key={key} className={card.row}>
								<a
									href={booking}
									aria-label={text.studioLabel.replace(
										"{studio}",
										studio,
									)}
									className={`${card.link} gap-4 sm:gap-10`}
								>
									<span className={`${card.name} ${font}`}>
										{studio}
									</span>
									<span className={card.icon}>
										<ArrowIcon className="shrink-0" />
									</span>
								</a>
							</li>
						);
					})}
				</ul>
			</div>
		</details>
	);
}
