import { siteUrl } from "../config/site.ts";

type PageMetaProps = {
	title: string;
	description: string;
	/** The page's own address, like /es/bare-skin. */
	path: string;
	/** What link previews show: a 1200 by 630 image and its description. */
	image: { src: string; alt: string };
};

/**
 * A page's title, description, canonical address and link-preview tags.
 * React 19 places them in the document's head, both when the build draws
 * the page and in the browser, so each page names itself in one place.
 * All addresses are absolute, on the live site: previews and search
 * engines need the full URL.
 */
export function PageMeta({ title, description, path, image }: PageMetaProps) {
	const url = siteUrl(path);
	return (
		<>
			<title>{title}</title>
			<meta name="description" content={description} />
			<link rel="canonical" href={url} />
			<meta property="og:type" content="website" />
			<meta property="og:site_name" content="Beauty Space Co" />
			<meta property="og:url" content={url} />
			<meta property="og:title" content={title} />
			<meta property="og:description" content={description} />
			<meta property="og:image" content={siteUrl(image.src)} />
			<meta property="og:image:width" content="1200" />
			<meta property="og:image:height" content="630" />
			<meta property="og:image:alt" content={image.alt} />
			<meta name="twitter:card" content="summary_large_image" />
			<meta name="twitter:image:alt" content={image.alt} />
		</>
	);
}
