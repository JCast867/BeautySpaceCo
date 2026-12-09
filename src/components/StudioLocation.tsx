import { studioAddress } from "../config/site.ts";
import { translations, useLanguage } from "../locales/language.ts";

/** The classes that change with the band's color. */
const looks = {
	cream: {
		section: "bg-primary text-espresso",
		soft: "text-espresso/80",
		link: "decoration-espresso/35 hover:decoration-espresso focus-visible:outline-espresso",
		// Painted in the band's own color, to cut gaps into the map's lines
		cutout: "fill-primary",
	},
	espresso: {
		section: "bg-espresso text-primary",
		soft: "text-primary/80",
		link: "decoration-primary/40 hover:decoration-primary focus-visible:outline-primary",
		cutout: "fill-espresso",
	},
} as const;

type StudioLocationProps = {
	/** The opposite of the page's color, so the band stands apart. */
	tone: keyof typeof looks;
};

/**
 * Where the studio is: its address, a link for directions, and a line
 * drawing of Main Street crossing the Fox River with the studio marked on
 * the East Dundee side. Each waxer's page ends here.
 */
export function StudioLocation({ tone }: StudioLocationProps) {
	const text = translations[useLanguage()].waxer.location;
	const look = looks[tone];

	return (
		<section
			aria-labelledby="location-heading"
			className={`py-14 sm:py-20 lg:py-24 ${look.section}`}
		>
			<div className="mx-auto grid max-w-7xl items-center gap-10 px-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,35rem)] lg:gap-22 lg:px-16">
				<div>
					<h2
						id="location-heading"
						className={`font-didone text-lg sm:text-[1.375rem] ${look.soft}`}
					>
						{text.heading}
					</h2>
					{/*
					 * Street, suite and town each start a line: the street
					 * and suite together don't fit the column at large type.
					 */}
					<address className="mt-3 font-didone text-[clamp(2.25rem,4.2vw,3.375rem)]/[1.15] text-balance not-italic">
						<span className="block">{studioAddress.street}</span>
						<span className="block">{studioAddress.suite}</span>
						<span className="block">{studioAddress.town}</span>
					</address>
					<p className={`mt-4 text-[0.9375rem] ${look.soft}`}>
						{text.appointments}
					</p>
					<a
						href={studioAddress.directions}
						target="_blank"
						rel="noreferrer"
						className={`mt-5 inline-block rounded-sm py-2 font-didone text-lg underline decoration-1 underline-offset-8 transition-colors duration-300 ease-glide focus-visible:outline-2 focus-visible:outline-offset-4 motion-reduce:transition-none ${look.link}`}
					>
						{text.directions}
					</a>
				</div>

				<StudioMap label={text.map} cutout={look.cutout} />
			</div>
		</section>
	);
}

/** The Fox River's course. Its banks are the same curve, shifted sideways. */
const river = "M168 -10C152 40 184 82 168 125S154 200 174 260";

type StudioMapProps = {
	/** What the map shows, read out in place of its drawing. */
	label: string;
	/** A fill in the band's color, for the bridge deck and the marker. */
	cutout: string;
};

/** Not to scale: just enough to say which side of the river to look on. */
function StudioMap({ label, cutout }: StudioMapProps) {
	return (
		<svg
			viewBox="0 0 400 250"
			role="img"
			aria-label={label}
			className="h-auto w-full"
		>
			<path
				d={river}
				fill="none"
				stroke="currentColor"
				strokeOpacity={0.12}
				strokeWidth={20}
			/>
			<path
				d={river}
				fill="none"
				stroke="currentColor"
				strokeWidth={1.1}
				transform="translate(-10 0)"
			/>
			<path
				d={river}
				fill="none"
				stroke="currentColor"
				strokeWidth={1.1}
				transform="translate(10 0)"
			/>
			{/* Main Street's bridge, covering the river where it crosses */}
			<rect x={146} y={119.5} width={44} height={11} className={cutout} />
			<path
				d="M0 119H400M0 131H400"
				fill="none"
				stroke="currentColor"
				strokeWidth={1.1}
			/>
			{/* the studio */}
			<circle
				cx={252}
				cy={125}
				r={13}
				stroke="currentColor"
				strokeWidth={1.1}
				className={cutout}
			/>
			<circle cx={252} cy={125} r={5} fill="currentColor" />
			{/* the label already says all of this, so the words stay silent */}
			<g aria-hidden="true" fill="currentColor" className="font-didone">
				<text
					x={76}
					y={78}
					textAnchor="middle"
					fontSize={13}
					letterSpacing={2}
				>
					WEST DUNDEE
				</text>
				<text
					x={318}
					y={78}
					textAnchor="middle"
					fontSize={13}
					letterSpacing={2}
				>
					EAST DUNDEE
				</text>
				<text
					x={192}
					y={30}
					fontSize={13}
					letterSpacing={2}
					fillOpacity={0.75}
				>
					FOX RIVER
				</text>
				<text
					x={20}
					y={110}
					fontSize={11}
					letterSpacing={2}
					fillOpacity={0.75}
				>
					MAIN ST
				</text>
				<text x={252} y={160} textAnchor="middle" fontSize={15}>
					Beauty Space Co
				</text>
			</g>
		</svg>
	);
}
