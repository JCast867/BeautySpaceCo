import { useEffect } from "react";
import { useLocation } from "react-router";

import shareImage from "../assets/share-home.jpg";
import { Hero } from "../components/Hero.tsx";
import { MeetOurWaxers } from "../components/MeetOurWaxers.tsx";
import { PageMeta } from "../components/PageMeta.tsx";
import { Services } from "../components/Services.tsx";
import { Vision } from "../components/Vision.tsx";
import { WhyUs } from "../components/WhyUs.tsx";
import { homePaths, translations, useLanguage } from "../locales/language.ts";

export function Home() {
	const language = useLanguage();
	const text = translations[language];
	useScrollToSection();
	return (
		<>
			{/* Link previews show the two of them, back to back. */}
			<PageMeta
				title={text.home.metaTitle}
				description={text.home.metaDescription}
				path={homePaths[language]}
				image={{ src: shareImage, alt: text.vision.imageAlt }}
			/>
			<Hero />
			<Services />
			<Vision />
			<MeetOurWaxers />
			<WhyUs />
		</>
	);
}

/**
 * The header's links lead back here from other pages, to an address like
 * /#services. The browser can only scroll there once the section exists,
 * which is after the app has drawn the page, so this scrolls for it.
 */
function useScrollToSection() {
	const { hash } = useLocation();
	useEffect(() => {
		if (hash !== "") {
			document.getElementById(hash.slice(1))?.scrollIntoView();
		}
	}, [hash]);
}
