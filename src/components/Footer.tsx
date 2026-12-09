import { Link, useLocation } from "react-router";

import { waxerAt } from "../config/waxers.ts";
import { homePaths, translations, useLanguage } from "../locales/language.ts";
import { LanguageLink } from "./LanguageLink.tsx";
import { ProfileLinks } from "./ProfileLinks.tsx";
import { SocialMenu } from "./SocialMenu.tsx";

/**
 * A light footer, as the waxers asked for: the site's name, its social
 * profiles and the details line, over a slim espresso bar. On a waxer's
 * own page the icons go straight to her profiles, so that footer names only
 * her studio.
 */
export function Footer() {
	const language = useLanguage();
	const text = translations[language];
	const waxer = waxerAt(useLocation().pathname);
	const details = [
		{ key: "area", label: text.footer.area },
		{ key: "services", label: text.footer.services },
		// Always Spanish, so screen readers pronounce it as Spanish
		{ key: "language", label: text.footer.language, lang: "es" },
	];

	return (
		<footer className="border-t border-espresso/10 bg-linen text-espresso">
			<div className="mx-auto flex max-w-7xl flex-col items-center px-5 py-14 text-center sm:px-8 lg:px-16 lg:py-20">
				<Link
					to={homePaths[language]}
					className="rounded-sm font-didone text-3xl/tight tracking-[0.02em] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-espresso lg:text-4xl/tight"
				>
					Beauty Space Co
				</Link>

				{waxer === undefined ? (
					<SocialMenu placement="footer" className="mt-5 lg:mt-7" />
				) : (
					<ProfileLinks
						waxer={waxer}
						look="footer"
						className="mt-5 lg:mt-7"
					/>
				)}

				<ul className="mt-4 flex flex-col items-center gap-2 text-xs font-medium tracking-[0.25em] text-espresso/75 uppercase lg:mt-6 lg:flex-row lg:gap-0">
					{details.map(({ key, label, lang }, index) => (
						<li key={key} lang={lang}>
							{index > 0 && (
								<span
									aria-hidden="true"
									className="hidden px-4 lg:inline"
								>
									/
								</span>
							)}
							{label}
						</li>
					))}
				</ul>

				{/* outside the details list, which is only the site's details */}
				<p className="mt-6 lg:mt-8">
					<LanguageLink className="rounded-sm py-2 font-didone text-lg underline decoration-espresso/35 decoration-1 underline-offset-8 transition-colors duration-300 ease-glide hover:decoration-espresso focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-espresso motion-reduce:transition-none" />
				</p>
			</div>

			{/*
			 * The year the site was built, fixed at build time: the page is
			 * drawn ahead of time, and the browser has to draw the same text
			 * when it takes over.
			 */}
			<p className="bg-espresso px-5 py-3.5 text-center text-[0.8125rem] tracking-[0.04em] text-primary/75">
				{text.footer.copyright.replace("{year}", __BUILD_YEAR__)}
			</p>
		</footer>
	);
}
