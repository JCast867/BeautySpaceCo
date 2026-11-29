import { Link } from "react-router";

import { waxerKeys, waxerPath, waxers } from "../config/waxers.ts";
import { translations, useLanguage } from "../locales/language.ts";

/**
 * Both waxers' photos, each linking to her own page. They stay side by side
 * at every screen size, even the narrowest phone, at the same size and
 * crop, so neither one reads as first. The thin line between them is the
 * one that separates the studios' names elsewhere on the site.
 */
export function MeetOurWaxers() {
	const language = useLanguage();
	const text = translations[language].meet;

	return (
		<section
			aria-labelledby="meet-heading"
			className="bg-primary py-14 text-espresso sm:py-20 lg:py-26"
		>
			<div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-16">
				<h2
					id="meet-heading"
					className="text-center font-didone text-4xl/tight uppercase sm:text-5xl/tight"
				>
					{text.heading}
				</h2>

				<ul className="mx-auto mt-8 grid max-w-230 grid-cols-2 sm:mt-12 lg:mt-14">
					{waxerKeys.map((key) => {
						const { name, studio, font, photo } = waxers[key];
						return (
							<li
								key={key}
								className="px-[clamp(0.75rem,4vw,3.5rem)] first:pl-0 last:border-l last:border-espresso/15 last:pr-0"
							>
								{/*
								 * The whole card is the link. Its name is what it
								 * shows, in that order: the studio, then "Meet
								 * Giselle". The photo adds nothing to it.
								 */}
								<Link
									to={waxerPath(key, language)}
									className="group/meet block rounded-sm text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-espresso"
								>
									<span className="relative block">
										<img
											src={photo.medium}
											srcSet={`${photo.small} 480w, ${photo.medium} 720w, ${photo.large} 960w`}
											sizes="(min-width: 64rem) 25rem, calc(50vw - 2rem)"
											width={960}
											height={1344}
											alt=""
											loading="lazy"
											decoding="async"
											className="aspect-5/7 w-full object-cover"
										/>
										{/* warms the grey studio backdrop, like the site's other photos */}
										<span
											aria-hidden="true"
											className="absolute inset-0 bg-[#f6ecdf] mix-blend-multiply"
										/>
									</span>
									<span
										className={`mt-[clamp(0.875rem,2vw,1.5rem)] block text-[clamp(1rem,5vw,2.5rem)] leading-tight ${font}`}
									>
										{studio}
									</span>
									{/* the arrow nudges forward like the hero's Book now */}
									<span className="mt-1 inline-flex items-center gap-2 py-1.5 font-didone text-[clamp(0.875rem,4vw,1.25rem)]">
										<span className="underline decoration-espresso/35 decoration-1 underline-offset-6 transition-colors duration-300 ease-glide group-hover/meet:decoration-espresso group-focus-visible/meet:decoration-espresso motion-reduce:transition-none">
											{text.link.replace("{name}", name)}
										</span>
										<svg
											viewBox="0 0 16 16"
											fill="none"
											stroke="currentColor"
											strokeWidth="1.25"
											strokeLinecap="round"
											strokeLinejoin="round"
											aria-hidden="true"
											className="size-3.5 shrink-0 transition-[translate] duration-300 ease-glide motion-safe:group-hover/meet:translate-x-1 motion-safe:group-focus-visible/meet:translate-x-1 motion-reduce:transition-none"
										>
											<path d="M1.5 8h12M10 4.5 13.5 8 10 11.5" />
										</svg>
									</span>
								</Link>
							</li>
						);
					})}
				</ul>
			</div>
		</section>
	);
}
