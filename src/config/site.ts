// Nothing here imports anything, so Node can load this file on its own.

/**
 * Where the site lives. The canonical links, link previews, robots.txt,
 * sitemap.xml and llms.txt all build their addresses from this, so moving
 * to a custom domain is this one edit (plus the domain setting in Netlify).
 */
export const siteOrigin = "https://beautyspaceco.netlify.app";

/** A page's full address on the live site, like https://…/es/bare-skin. */
export function siteUrl(path: string) {
	return new URL(path, siteOrigin).href;
}

/**
 * Each studio's Square booking site. The site's front page is the booking
 * page: Square's own /s/appointments link leads back to it.
 */
export const bookingLinks = {
	bareSkinCo: "https://thebareskinco.square.site/",
	cherryGlowStudio: "https://cherry-glow-studio.square.site/",
};

const street = "10 E Main St";
const suite = "Suite 108A";
const town = "East Dundee, IL 60118";

// The studio's address, as listed on both Square sites (checked 2026-12-04).
export const studioAddress = {
	street,
	suite,
	town,
	/** Opens the address in Google Maps, or in the maps app on a phone. */
	directions: `https://www.google.com/maps/search/?${new URLSearchParams({
		api: "1",
		query: `${street}, ${suite}, ${town}`,
	}).toString()}`,
};

export const socialLinks = {
	bareSkinCo: {
		instagram: "https://www.instagram.com/_thebareskinco",
		tiktok: "https://www.tiktok.com/@_thebareskinco",
	},
	cherryGlowStudio: {
		instagram: "https://www.instagram.com/cherryglow.studioo",
		tiktok: "https://www.tiktok.com/@cherryy_glow_studio",
	},
};
