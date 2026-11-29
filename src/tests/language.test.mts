import type { ComponentProps, ComponentType, ReactNode } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";

import { DesktopLinks } from "../components/DesktopLinks.tsx";
import { Header } from "../components/Header.tsx";
import { MenuButton, MobileMenu } from "../components/MobileMenu.tsx";
import { initializeLanguage } from "../locales/bootstrap.ts";
import { useLanguage } from "../locales/language.ts";
import { getNavigation } from "../locales/navigation.ts";

type Redirect = {
	state: unknown;
	title: string;
	url: string | URL | null | undefined;
};

type TestBrowser = NonNullable<Parameters<typeof initializeLanguage>[0]> & {
	redirects: Redirect[];
};

function browser(
	pathname: string,
	language: string,
	blocked = false,
): TestBrowser {
	const storage = new Map<string, string>();
	const redirects: Redirect[] = [];
	return {
		location: { pathname, search: "?ref=test", hash: "#content" },
		navigator: { language },
		sessionStorage: {
			getItem(key) {
				if (blocked) {
					throw new Error("Storage blocked");
				}
				return storage.get(key) ?? null;
			},
			setItem: (key, value) => {
				storage.set(key, value);
			},
		},
		history: {
			state: { existing: true },
			replaceState: (state, title, url) => {
				redirects.push({
					state: state as unknown,
					title,
					url,
				});
			},
		},
		redirects,
	};
}

function render(path: string, element: ReactNode) {
	return renderToStaticMarkup(
		createElement(MemoryRouter, { initialEntries: [path] }, element),
	);
}

function LanguageProbe() {
	return createElement("span", null, useLanguage());
}

test("Spanish browser redirect runs once and preserves URL details and history state", () => {
	const environment = browser("/", "es-MX");
	initializeLanguage(environment);
	expect(environment.redirects).toEqual([
		{
			state: { existing: true },
			title: "",
			url: "/es?ref=test#content",
		},
	]);
	// Removing /es and reloading in the same tab must leave English available.
	initializeLanguage(environment);
	expect(environment.redirects).toHaveLength(1);
});

for (const [path, language, blocked] of [
	["/es", "en-US", false],
	["/es/services", "es", false],
	["/services", "es", false],
	["/", "en-US", false],
	["/", "es", true],
] as const) {
	test(`honors explicit URL ${path}, browser ${language}, blocked storage ${blocked}`, () => {
		const environment = browser(path, language, blocked);
		initializeLanguage(environment);
		expect(environment.redirects).toEqual([]);
	});
}

test("direct Spanish entry also prevents a later automatic English override", () => {
	const environment = browser("/es", "es");
	initializeLanguage(environment);
	environment.location.pathname = "/";
	initializeLanguage(environment);
	expect(environment.redirects).toEqual([]);
});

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

for (const [language, path, labels] of [
	["en", "/", ["Home", "Services", "About"]],
	["es", "/es", ["Inicio", "Servicios", "Nosotros"]],
] as const) {
	const components: ReadonlyArray<
		ComponentType<ComponentProps<typeof MobileMenu>>
	> = [DesktopLinks, MobileMenu];
	for (const Component of components) {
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
			).toEqual(["#", "#services", "#about"]);
			expect(html).not.toContain('aria-current="page"');
			const text = html.replaceAll(/<[^>]*>/gu, "");
			expect(text).toBe(labels.join(""));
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
