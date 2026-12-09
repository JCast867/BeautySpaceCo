import type { WaxerKey } from "../config/waxers.ts";
import { waxers } from "../config/waxers.ts";
import { translations, useLanguage } from "../locales/language.ts";
import { RisingFill } from "./RisingFill.tsx";
import { platforms } from "./socials.ts";

const looks = {
	header: {
		link: "group/fill relative isolate flex size-10 items-center justify-center overflow-hidden rounded-full transition-colors duration-500 ease-glide hover:text-primary focus-visible:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso motion-reduce:transition-none",
		hasFill: true,
	},
	footer: {
		link: "flex size-12 items-center justify-center rounded-full transition-colors duration-300 ease-glide hover:bg-espresso/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso motion-reduce:transition-none",
		hasFill: false,
	},
};

type ProfileLinksProps = {
	waxer: WaxerKey;
	/** The header's icons match its other round buttons; the footer's are larger. */
	look: keyof typeof looks;
	className?: string;
};

/**
 * Her own Instagram and TikTok, straight to her profiles. Her page uses
 * these instead of the cards that name both studios, so it names only
 * hers.
 */
export function ProfileLinks({
	waxer,
	look,
	className = "",
}: ProfileLinksProps) {
	const text = translations[useLanguage()].social;
	const { studio, profiles } = waxers[waxer];
	const { link, hasFill } = looks[look];

	return (
		<ul className={`flex items-center gap-1 ${className}`}>
			{platforms.map(({ key, label, icon: Icon }) => (
				<li key={key}>
					<a
						href={profiles[key]}
						target="_blank"
						rel="noreferrer"
						aria-label={text.profileLabel
							.replace("{studio}", studio)
							.replace("{platform}", label)}
						className={link}
					>
						{hasFill && <RisingFill />}
						<Icon />
					</a>
				</li>
			))}
		</ul>
	);
}
