import { useEffect } from "react";

/** Names the browser tab while a page is open, then gives the site's title back. */
export function usePageTitle(title: string) {
	useEffect(() => {
		const siteTitle = document.title;
		document.title = title;
		return () => {
			document.title = siteTitle;
		};
	}, [title]);
}
