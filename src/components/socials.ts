import type { JSX } from "react";

import type { socialLinks } from "../config/site.ts";
import type { WaxerKey } from "../config/waxers.ts";
import { waxerKeys, waxers } from "../config/waxers.ts";
import { InstagramIcon, TikTokIcon } from "./Icons.tsx";

export type Platform = keyof typeof socialLinks.bareSkinCo;

export type Studio = {
	waxer: WaxerKey;
	name: string;
	/** Each studio's name is always set in its own signature script. */
	font: string;
	profiles: Record<Platform, string>;
};

export const platforms: ReadonlyArray<{
	key: Platform;
	label: string;
	icon: () => JSX.Element;
}> = [
	{ key: "instagram", label: "Instagram", icon: InstagramIcon },
	{ key: "tiktok", label: "TikTok", icon: TikTokIcon },
];

// Shared by the header, mobile menu and footer so all point to the same
// profiles, in the site's order: Bare Skin Co, then Cherry Glow Studio.
export const studios: readonly Studio[] = waxerKeys.map((key) => ({
	waxer: key,
	name: waxers[key].studio,
	font: waxers[key].font,
	profiles: waxers[key].profiles,
}));
