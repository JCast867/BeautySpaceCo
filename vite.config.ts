import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

import { netlifyPreview } from "./scripts/netlifyPreview.mts";

// https://vite.dev/config/
export default defineConfig({
	// The footer's copyright year. It's fixed when the site is built, so
	// the page drawn ahead of time and the browser show the same year.
	define: {
		__BUILD_YEAR__: JSON.stringify(String(new Date().getFullYear())),
	},
	// `vite build` makes both bundles in one run: the browser's in dist/,
	// then the server's in dist-ssr/, which scripts/prerender.mts runs.
	// Shared, so this file is read once for both and they get the same
	// year, even in a build that runs past New Year's midnight. Without it,
	// Vite reads the file again for each bundle.
	builder: { sharedConfigBuild: true },
	environments: {
		ssr: {
			build: {
				outDir: "dist-ssr",
				// The server bundle only draws pages; public/ belongs in dist alone.
				copyPublicDir: false,
				rolldownOptions: { input: "src/entryServer.tsx" },
			},
		},
	},
	test: {
		environment: "node",
		include: ["src/tests/**/*.test.mts"],
	},
	// netlifyPreview makes `vite preview` answer like Netlify.
	plugins: [react({ compiler: true }), tailwindcss(), netlifyPreview()],
});
