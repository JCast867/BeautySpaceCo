import heroSmall from "../assets/hero-768.webp";
import heroMedium from "../assets/hero-1280.webp";
import heroLarge from "../assets/hero-1920.webp";
import heroExtraLarge from "../assets/hero-2560.webp";
import { translations, useLanguage } from "../locales/language.ts";
import { BookChooser } from "./BookChooser.tsx";

export function Hero() {
	const text = translations[useLanguage()].hero;

	return (
		<section
			aria-labelledby="hero-heading"
			className="relative z-10 flex min-h-116 items-center bg-espresso text-primary sm:min-h-128"
		>
			<img
				src={heroMedium}
				srcSet={`${heroSmall} 768w, ${heroMedium} 1280w, ${heroLarge} 1920w, ${heroExtraLarge} 2560w`}
				sizes="100vw"
				width={1280}
				height={1024}
				alt=""
				fetchPriority="high"
				className="absolute inset-0 -z-20 size-full object-cover object-[65%_45%] sm:object-center"
			/>
			<div
				aria-hidden="true"
				className="absolute inset-0 -z-10 bg-linear-to-r from-black/85 via-black/60 to-black/60"
			/>

			<div className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:px-16">
				<div className="max-w-xl">
					<p className="mb-7 text-xs font-medium tracking-[0.25em] uppercase sm:text-sm">
						{text.eyebrow}
					</p>
					<h1
						id="hero-heading"
						className="font-didone text-5xl/tight tracking-tight uppercase sm:text-6xl/tight"
					>
						<span className="block">{text.headingFirst}</span>
						<span className="block">{text.headingSecond}</span>
					</h1>
					<p className="mt-5 max-w-md text-base/relaxed text-primary/90 sm:text-lg/relaxed">
						{text.description}
					</p>
					{/*
					 * Opens a card with both studios. The section above stays
					 * stacked over the next one, so the card can hang past
					 * its bottom edge.
					 */}
					<BookChooser look="hero">
						{text.book}
						<span
							aria-hidden="true"
							className="text-xl leading-none transition-[translate] duration-200 ease-out motion-safe:group-hover/booking:translate-x-1 motion-safe:group-focus-visible/booking:translate-x-1 motion-safe:group-active/booking:translate-x-1 motion-reduce:transition-none"
						>
							&rarr;
						</span>
					</BookChooser>
				</div>
			</div>
		</section>
	);
}
