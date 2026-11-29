import { Link, useLocation } from "react-router";

import { waxerAt, waxers } from "../config/waxers.ts";
import { homePaths, translations, useLanguage } from "../locales/language.ts";
import { SocialMenu } from "./SocialMenu.tsx";
import { platforms } from "./socials.ts";

// The year the site was opened in, for the copyright line. Read once here,
// since a component has to draw the same way every time it renders.
const year = String(new Date().getFullYear());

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
					<ul className="mt-5 flex gap-1 lg:mt-7">
						{platforms.map(({ key, label, icon: Icon }) => (
							<li key={key}>
								<a
									href={waxers[waxer].profiles[key]}
									target="_blank"
									rel="noreferrer"
									aria-label={text.social.profileLabel
										.replace(
											"{studio}",
											waxers[waxer].studio,
										)
										.replace("{platform}", label)}
									className="flex size-12 items-center justify-center rounded-full transition-colors duration-300 ease-glide hover:bg-espresso/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso motion-reduce:transition-none"
								>
									<Icon />
								</a>
							</li>
						))}
					</ul>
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
			</div>

			<p className="bg-espresso px-5 py-3.5 text-center text-[0.8125rem] tracking-[0.04em] text-primary/75">
				{text.footer.copyright.replace("{year}", year)}
			</p>
		</footer>
	);
}
