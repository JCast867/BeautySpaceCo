import { PageMeta } from "../components/PageMeta.tsx";
import { platforms } from "../components/socials.ts";
import { StudioLocation } from "../components/StudioLocation.tsx";
import type { WaxerKey } from "../config/waxers.ts";
import { waxerPath, waxers } from "../config/waxers.ts";
import { translations, useLanguage } from "../locales/language.ts";

/** The classes that change with the page's color. */
const looks = {
	cream: {
		section: "bg-primary text-espresso",
		soft: "text-espresso/80",
		button: "bg-espresso text-primary hover:bg-mocha focus-visible:bg-mocha focus-visible:outline-espresso active:bg-mocha",
		link: "decoration-espresso/35 hover:decoration-espresso focus-visible:outline-espresso",
	},
	espresso: {
		section: "bg-espresso text-primary",
		soft: "text-primary/80",
		button: "bg-primary text-espresso hover:bg-white focus-visible:bg-white focus-visible:outline-primary active:bg-white",
		link: "decoration-primary/40 hover:decoration-primary focus-visible:outline-primary",
	},
} as const;

type WaxerProps = {
	waxer: WaxerKey;
};

/**
 * Each esthetician's own page, built from one template: her studio's name
 * in its script, her portrait, and her intro set as a note she signs. The
 * page takes the color of the suit she wore for the shoot. It ends with
 * where to find the studio rather than with the other waxer, so the page
 * is hers alone.
 */
export function Waxer({ waxer: key }: WaxerProps) {
	const language = useLanguage();
	const text = translations[language];
	const page = text.waxer;
	const copy = text.waxers[key];
	const waxer = waxers[key];
	const look = looks[waxer.tone];

	function fill(template: string) {
		return template
			.replace("{name}", waxer.name)
			.replace("{studio}", waxer.studio);
	}

	return (
		<>
			{/*
			 * The tab shows her studio's name alone. Her own name is in the
			 * description that search results show beneath it.
			 */}
			<PageMeta
				title={waxer.studio}
				description={fill(page.metaDescription)}
				path={waxerPath(key, language)}
				image={{ src: waxer.shareImage, alt: copy.shareImageAlt }}
			/>
			<section
				aria-labelledby="waxer-heading"
				className={`pt-10 pb-14 sm:pt-14 sm:pb-20 lg:pt-20 lg:pb-26 ${look.section}`}
			>
				<div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-16">
					{/*
					 * Her studio's name, written large in its own script. It
					 * fits one line on a wide screen and breaks between words
					 * on smaller ones.
					 */}
					<h1
						id="waxer-heading"
						className={`text-[clamp(3rem,15vw,8.75rem)] leading-tight text-balance ${waxer.font}`}
					>
						{waxer.studio}
					</h1>

					{/*
					 * Her photo comes first on phones and tablets, then sits
					 * beside her note from desktop. On smaller desktops both
					 * columns give up width evenly, so the note never gets
					 * cramped beside a full-size photo.
					 */}
					<div className="mt-7 grid gap-8 sm:mt-10 lg:grid-cols-[minmax(0,30rem)_minmax(0,37.5rem)] lg:items-center lg:justify-between lg:gap-16">
						<div className="max-w-md lg:max-w-none">
							<div
								className={`relative ${waxer.framed ? "shadow-frame" : ""}`}
							>
								<img
									src={waxer.photo.medium}
									srcSet={`${waxer.photo.small} 480w, ${waxer.photo.medium} 720w, ${waxer.photo.large} 960w`}
									sizes="(min-width: 64rem) 30rem, (min-width: 40rem) 28rem, calc(100vw - 2.5rem)"
									width={960}
									height={1344}
									alt={copy.imageAlt}
									fetchPriority="high"
									decoding="async"
									className="aspect-5/7 w-full object-cover"
								/>
								{/* warms the grey studio backdrop, like the site's other photos */}
								<div
									aria-hidden="true"
									className="absolute inset-0 bg-[#f6ecdf] mix-blend-multiply"
								/>
							</div>
						</div>

						<div className="max-w-150">
							{copy.about.map((paragraph) => (
								<p
									key={paragraph}
									className="font-didone text-[clamp(1.3125rem,calc(0.875rem+0.95vw),1.625rem)]/normal text-pretty not-first:mt-[1.1em]"
								>
									{paragraph}
								</p>
							))}
							<p className="mt-[1.1em] font-didone text-[clamp(1.3125rem,calc(0.875rem+0.95vw),1.625rem)]/normal">
								{copy.signoff}
							</p>
							{/* she signs it in her studio's script */}
							<p
								className={`mt-2 text-[3.5rem]/[1.2] lg:text-7xl/[1.2] ${waxer.font}`}
							>
								{waxer.name}
							</p>
							<p
								className={`mt-1 text-sm tracking-[0.02em] ${look.soft}`}
							>
								{page.role}
							</p>

							<div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-5 lg:mt-11">
								<a
									href={waxer.booking}
									className={`group/booking inline-flex min-h-14 items-center justify-center gap-4 px-7 py-4 text-sm font-semibold tracking-[0.2em] uppercase transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-4 motion-reduce:transition-none sm:gap-5 sm:px-9 ${look.button}`}
								>
									{fill(page.book)}
									<span
										aria-hidden="true"
										className="text-xl leading-none transition-[translate] duration-200 ease-out motion-safe:group-hover/booking:translate-x-1 motion-safe:group-focus-visible/booking:translate-x-1 motion-safe:group-active/booking:translate-x-1 motion-reduce:transition-none"
									>
										&rarr;
									</span>
								</a>
								<ul
									role="list"
									className="flex flex-wrap gap-x-7"
								>
									{platforms.map(
										({ key: platform, label }) => (
											<li key={platform}>
												<a
													href={
														waxer.profiles[platform]
													}
													target="_blank"
													rel="noreferrer"
													aria-label={text.social.profileLabel
														.replace(
															"{studio}",
															waxer.studio,
														)
														.replace(
															"{platform}",
															label,
														)}
													className={`rounded-sm py-2 font-didone text-lg underline decoration-1 underline-offset-8 transition-colors duration-300 ease-glide focus-visible:outline-2 focus-visible:outline-offset-4 motion-reduce:transition-none ${look.link}`}
												>
													{label}
												</a>
											</li>
										),
									)}
								</ul>
							</div>
						</div>
					</div>
				</div>
			</section>

			<StudioLocation
				tone={waxer.tone === "cream" ? "espresso" : "cream"}
			/>
		</>
	);
}
