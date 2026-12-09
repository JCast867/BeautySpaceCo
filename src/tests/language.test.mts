import type { ComponentProps, ComponentType, ReactNode } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { DesktopLinks } from "../components/DesktopLinks.tsx";
import { Header } from "../components/Header.tsx";
import { MenuButton, MobileMenu } from "../components/MobileMenu.tsx";
import { useLanguage } from "../locales/language.ts";
import { getNavigation } from "../locales/navigation.ts";

function render(path: string, element: ReactNode) {
	return renderToStaticMarkup(
		createElement(MemoryRouter, { initialEntries: [path] }, element),
	);
}

function LanguageProbe() {
	return createElement("span", null, useLanguage());
}

// The redirect from / to /es lives in index.html's inline script, before
// anything draws. src/tests/languageScript.test.mts covers it.

for (const [path, expected] of [
	["/es", "es"],
	["/es/", "es"],
	["/ES/services", "es"],
	["/es/about", "es"],
	["/", "en"],
	["/essential", "en"],
] as const) {
	test(`language follows router matching for ${path}`, () => {
		expect(render(path, createElement(LanguageProbe))).toBe(
			`<span>${expected}</span>`,
		);
	});
}

for (const [language, path, labels, other] of [
	[
		"en",
		"/",
		["Home", "Services", "About"],
		{ href: "/es", name: "Español" },
	],
	[
		"es",
		"/es",
		["Inicio", "Servicios", "Nosotros"],
		{ href: "/", name: "English" },
	],
] as const) {
	const components: ReadonlyArray<
		ComponentType<ComponentProps<typeof MobileMenu>>
	> = [DesktopLinks, MobileMenu];
	for (const Component of components) {
		// The menu also leads to this page in the other language.
		const extra = Component === MobileMenu ? [other] : [];
		test(`${Component.name}: translated section links stay on ${path}`, () => {
			const html = render(
				path,
				createElement(Component, {
					links: getNavigation(language),
					studios: [],
					isOpen: true,
					onNavigate() {},
				}),
			);
			expect(
				Array.from(
					html.matchAll(/href="([^"]+)"/gu),
					(match) => match[1],
				),
			).toEqual([
				"#",
				"#services",
				"#about",
				...extra.map(({ href }) => href),
			]);
			expect(html).not.toContain('aria-current="page"');
			const text = html.replaceAll(/<[^>]*>/gu, "");
			expect(text).toBe(
				[...labels, ...extra.map(({ name }) => name)].join(""),
			);
		});
	}
}

/** Where the links in the header's main navigation lead. */
function navigationLinks(html: string) {
	const nav = /<nav\b[^>]*>(.*?)<\/nav>/su.exec(html)?.[1] ?? "";
	return Array.from(nav.matchAll(/href="([^"]+)"/gu), (match) => match[1]);
}

// Away from the home page, like on a waxer's own page, the same links lead
// back to the home page's sections in that language.
for (const [path, hrefs] of [
	["/cherry-glow", ["/", "/#services", "/#about"]],
	["/es/bare-skin", ["/es", "/es#services", "/es#about"]],
] as const) {
	test(`header links on ${path} lead back to the home page's sections`, () => {
		expect(navigationLinks(render(path, createElement(Header)))).toEqual(
			hrefs,
		);
	});
}

test("Spanish menu accessibility labels are translated and controls reference the real ID", () => {
	const button = render(
		"/es",
		createElement(MenuButton, { ref: null, isOpen: false, onToggle() {} }),
	);
	expect(button).toMatch(/aria-label="Abrir Menú"/u);
	expect(button).toMatch(/aria-controls="mobile-menu"/u);
	const menu = render(
		"/es",
		createElement(MobileMenu, {
			links: getNavigation("es"),
			studios: [],
			isOpen: true,
			onNavigate() {},
		}),
	);
	expect(menu).toMatch(/id="mobile-menu"/u);
	expect(menu).toMatch(/aria-label="Navegación móvil"/u);
});

test("Spanish header translates navigation, social accessibility labels, and complete booking text", () => {
	const html = render("/es", createElement(Header));
	expect(html).toMatch(/aria-label="Navegación principal"/u);
	expect(html).toMatch(/aria-label="Síguenos en Instagram"/u);
	expect(html).toMatch(/aria-label="Bare Skin Co en Instagram"/u);
	expect(html).toMatch(/aria-label="Cherry Glow Studio en TikTok"/u);
	expect(html).toMatch(/>Reservar cita</u);
	expect(html).not.toMatch(/&nbsp;now/u);
});

// The site's name in the header leads home in the page's own language.
for (const [path, home] of [
	["/", "/"],
	["/bare-skin", "/"],
	["/es", "/es"],
	["/es/cherry-glow", "/es"],
] as const) {
	test(`header wordmark on ${path} leads to ${home}`, () => {
		expect(render(path, createElement(Header))).toMatch(
			new RegExp(
				`<a\\b[^>]*href="${home}"[^>]*>Beauty Space Co</a>`,
				"u",
			),
		);
	});
}
