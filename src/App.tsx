import { useEffect } from "react";
import type { DataRouter } from "react-router";
import { RouterProvider } from "react-router";

type AppProps = {
	/** The browser's router from main.tsx, or one in memory in tests. */
	router: DataRouter;
};

export function App({ router }: AppProps) {
	// Marks the page once React has taken it over and answers clicks and
	// keys. The browser tests wait for it.
	useEffect(() => {
		document.documentElement.dataset["ready"] = "";
	}, []);
	return <RouterProvider router={router} />;
}
