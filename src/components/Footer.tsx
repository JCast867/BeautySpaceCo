import { Link, useLocation } from "react-router";

import footerSmall from "../assets/footer-768.webp";
import footerMedium from "../assets/footer-1280.webp";
import footerLarge from "../assets/footer-1920.webp";
import footerExtraLarge from "../assets/footer-2560.webp";
import { waxerAt } from "../config/waxers.ts";
import { homePaths, translations, useLanguage } from "../locales/language.ts";
import { LanguageLink } from "./LanguageLink.tsx";
import { ProfileLinks } from "./ProfileLinks.tsx";
import { SocialMenu } from "./SocialMenu.tsx";

/**
 * The site's name, its social profiles and the details line, in cream over
 * the waxers' flat-lay photo, darkened so the text reads, above a slim
 * espresso bar. Giselle's side of the photo comes first, on the left. The
 * photo is on every page, a waxer's own included, by the owners' choice.
 * On her page the icons go straight to her profiles, so its text names
 * only her studio.
 */
export function Footer() {
	const language = useLanguage();
	const text = translations[language];
	const waxer = waxerAt(useLocation().pathname);
	const details = [
		{ key: "area", label: text.footer.area },
		{ key: "services", label: text.footer.services },
	];
	return (
		// Espresso under the photo too, so the cream text reads before the
		// photo, which loads only as the footer nears, arrives.
		<footer className="bg-espresso">
			<div className="relative isolate text-primary">
				<img
					src={footerMedium}
					srcSet={`${footerSmall} 768w, ${footerMedium} 1280w, ${footerLarge} 1920w, ${footerExtraLarge} 2560w`}
					sizes="100vw"
					width={1280}
					height={1024}
					alt=""
					loading="lazy"
					decoding="async"
					className="absolute inset-0 -z-20 size-full object-cover"
				/>
				<div
					aria-hidden="true"
					className="absolute inset-0 -z-10 bg-espresso/85"
				/>
				<div className="mx-auto flex max-w-7xl flex-col items-center px-5 py-14 text-center sm:px-8 lg:px-16 lg:py-20">
					<Link
						to={homePaths[language]}
						className="rounded-sm font-didone text-3xl/tight tracking-[0.02em] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary lg:text-4xl/tight"
					>
						Beauty Space Co
					</Link>

					{waxer === undefined ? (
						<SocialMenu
							placement="footer"
							className="mt-5 lg:mt-7"
						/>
					) : (
						<ProfileLinks
							waxer={waxer}
							look="footer"
							className="mt-5 lg:mt-7"
						/>
					)}

					<ul
						role="list"
						className="mt-4 flex flex-col items-center gap-2 text-xs font-medium tracking-[0.25em] text-primary/85 uppercase lg:mt-6 lg:flex-row lg:gap-0"
					>
						{details.map(({ key, label }, index) => (
							<li key={key}>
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
						{/*
						 * The last detail is the way to this page in the other
						 * language, said in that language: "Se habla español" on
						 * English pages, "We speak English" on Spanish ones.
						 */}
						<li>
							<span
								aria-hidden="true"
								className="hidden px-4 lg:inline"
							>
								/
							</span>
							<LanguageLink className="inline-block rounded-sm py-2 underline decoration-current decoration-1 underline-offset-4 transition-colors duration-300 ease-glide hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none">
								{text.footer.language}
							</LanguageLink>
						</li>
					</ul>
				</div>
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
