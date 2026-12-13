import { expect, test } from "@playwright/test";

import { siteOrigin } from "../../config/site.ts";
import {
	canonicalLinks,
	crawlersSkipping,
	openPage,
	sitePages,
} from "./pages.mts";

for (const {
	name,
	outline,
	path,
	title,
	language,
	description,
	canonical,
} of sitePages) {
	test.describe(name, () => {
		test.beforeEach(async ({ page }) => {
			await openPage(page, path);
		});

		// WCAG 2.4.2 Page Titled: the tab says which page this is, and
		// it's the first thing a screen reader announces when it opens.
		// Only one title, the page's own: React adds a page's title beside
		// any already there, and search engines may pick either.
		test("has a title that names the page", async ({ page }) => {
			await expect(page.locator("head > title")).toHaveCount(1);
			await expect(page).toHaveTitle(title);
		});

		// WCAG 3.1.1 Language of Page: screen readers pick their voice from
		// it. Search results show the description under the title.
		test("states its language and one description", async ({ page }) => {
			await expect(page.locator("html")).toHaveAttribute(
				"lang",
				language,
			);
			const descriptions = page.locator(
				'head > meta[name="description"]',
			);
			await expect(descriptions).toHaveCount(1);
			await expect(descriptions).toHaveAttribute("content", description);
		});

		// One full address per page, which link previews share too. A
		// not-found page has no address of its own, and asks search engines
		// to leave it out.
		if (canonical === null) {
			test("has no canonical address and stays out of search results", async ({
				page,
			}) => {
				await expect(page.locator(canonicalLinks)).toHaveCount(0);
				expect(await crawlersSkipping(page)).toContain("robots");
			});
		} else {
			test("has one canonical address, which its link preview shares", async ({
				page,
			}) => {
				const link = page.locator(`head > ${canonicalLinks}`);
				await expect(link).toHaveCount(1);
				await expect(link).toHaveAttribute("href", canonical);
				await expect(
					page.locator('head > meta[property="og:url"]'),
				).toHaveAttribute("content", canonical);
			});
		}

		// Playwright's model of the accessibility tree, built by the ARIA
		// rules: every landmark, heading, list, link, button and image, with
		// its name. A browser's own tree can differ: WebKit, for one, gives
		// VoiceOver a list without bullets as a plain group unless it says
		// role="list", as the site's lists do. The saved copy lives in
		// screenReader.spec.mts-snapshots/. When a change to the page is
		// intended, review the diff, then save the new version with
		// `pnpm run test:a11y --update-snapshots`.
		test("matches the saved screen reader outline", async ({
			page,
		}, testInfo) => {
			await expect(page.locator("body")).toMatchAriaSnapshot({
				name: `${outline}-${testInfo.project.name}.aria.yml`,
			});
		});
	});
}

// A page's title and description leave with it. Going back home from a
// studio's page has to bring back the home page's own, not keep the
// studio's.
test("visiting a studio and going back restores the home page metadata", async ({
	page,
}) => {
	await openPage(page, "/es");
	const homeTitle = await page.title();
	const description = page.locator('head > meta[name="description"]');
	const readDescriptions = () =>
		description.evaluateAll((tags) =>
			tags.map((tag) => tag.getAttribute("content")),
		);
	const homeDescriptions = await readDescriptions();
	const canonicalLink = page.locator(`head > ${canonicalLinks}`);
	const homeCanonical = await canonicalLink.getAttribute("href");

	await page
		.getByRole("link", { name: "Bare Skin Co Conoce a Giselle" })
		.press("Enter");
	await expect(page).toHaveTitle("Bare Skin Co");
	await expect(description).toHaveAttribute(
		"content",
		/Bare Skin Co.*depilación con cera.*Giselle/u,
	);

	await expect(canonicalLink).toHaveAttribute(
		"href",
		`${siteOrigin}/es/bare-skin`,
	);

	await page.goBack();
	await expect(page).toHaveTitle(homeTitle);
	expect(await readDescriptions()).toEqual(homeDescriptions);
	await expect(canonicalLink).toHaveCount(1);
	await expect(canonicalLink).toHaveAttribute("href", String(homeCanonical));
});
