import { useEffect } from "react";
import { useLocation } from "react-router";

import { Hero } from "../components/Hero.tsx";
import { MeetOurWaxers } from "../components/MeetOurWaxers.tsx";
import { Services } from "../components/Services.tsx";
import { Vision } from "../components/Vision.tsx";
import { WhyUs } from "../components/WhyUs.tsx";

export function Home() {
	useScrollToSection();
	return (
		<>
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
