import type { WaxerKey } from "../config/waxers.ts";
import { waxers } from "../config/waxers.ts";
import { translations, useLanguage } from "../locales/language.ts";
import { RisingFill } from "./RisingFill.tsx";
import { platforms } from "./socials.ts";

const looks = {
	header: {
		link: "group/fill relative isolate flex size-10 items-center justify-center overflow-hidden rounded-full transition-colors duration-500 ease-glide hover:text-primary focus-visible:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso motion-reduce:transition-none",
		fill: "espresso",
	},
	// Cream over the footer's darkened photo, like the shared pages' icons.
	footer: {
		link: "group/fill relative isolate flex size-12 items-center justify-center overflow-hidden rounded-full text-primary transition-colors duration-500 ease-glide hover:text-espresso focus-visible:text-espresso focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
		fill: "primary",
	},
} as const;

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
	const { link, fill } = looks[look];

	return (
		<ul role="list" className={`flex items-center gap-1 ${className}`}>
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
						<RisingFill tone={fill} />
						<Icon />
					</a>
				</li>
			))}
		</ul>
	);
}
