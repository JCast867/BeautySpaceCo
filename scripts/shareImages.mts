// Makes the link-preview images and the home-screen icon. Run it by hand
// after changing a crop or a source photo: node scripts/shareImages.mts
//
// Chromium draws each image and saves a screenshot, which also leaves out
// the photos' camera metadata. The browser side stays in HTML strings,
// because this project's Node settings have no DOM types.
import { chromium } from "@playwright/test";

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const assets = path.join(root, "src", "assets");

/** Link previews are 1200 by 630, the size Facebook, LinkedIn and X ask for. */
const share = { width: 1200, height: 630 };

type Crop = {
	/** A photo from the shoot, in src/assets. */
	source: string;
	/** Where the preview goes, in src/assets so Vite fingerprints it. */
	output: string;
	/** The photo's full size, in pixels. */
	size: readonly [width: number, height: number];
	/** The part to keep, in the photo's pixels: x, y, width, height. */
	box: readonly [x: number, y: number, width: number, height: number];
};

const crops: readonly Crop[] = [
	// Back to back, both facing the camera: Giselle on the left, so Bare
	// Skin Co comes first.
	{
		source: "IMG_8684.jpeg",
		output: "share-home.jpg",
		size: [3830, 5362],
		box: [0, 300, 3830, 2011],
	},
	// Her page portrait is only 1060 pixels wide, so this crop is enlarged
	// by about 13%. Swap in the full-size original if it turns up.
	{
		source: "407DE74F-7506-4DC3-99F7-C68EBED75E41.PNG",
		output: "share-bare-skin.jpg",
		size: [1060, 1484],
		box: [0, 120, 1060, 556],
	},
	{
		source: "IMG_9764.JPG",
		output: "share-cherry-glow.jpg",
		size: [3763, 5268],
		box: [1053, 487, 2710, 1423],
	},
];

function cropPage({ size, box }: Crop, image: string) {
	const scale = share.width / box[2];
	const px = (value: number) => `${String(value * scale)}px`;
	return `<!doctype html><html><body style="margin:0">
		<div style="width:${String(share.width)}px;height:${String(share.height)}px;background:url(${image}) ${px(-box[0])} ${px(-box[1])} / ${px(size[0])} ${px(size[1])} no-repeat"></div>
	</body></html>`;
}

/**
 * The favicon's mark, redrawn large enough for a phone's home screen: a
 * white Didone B in a thin ring with a dot on each side, on the same
 * mauve-gray. The ring stays well inside the square, clear of the rounded
 * corners iOS cuts.
 */
const iconPage = `<!doctype html><html><head>
	<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Antic+Didone&display=block" />
	<style>
		body { margin: 0; }
		.icon { position: relative; width: 180px; height: 180px; background: #d2c8c5; display: grid; place-items: center; }
		.ring { position: absolute; inset: 17px; border: 1.5px solid #fff; border-radius: 50%; }
		.dot { position: absolute; top: 50%; width: 6px; height: 6px; margin-top: -3px; border-radius: 50%; background: #d2c8c5; border: 1.5px solid #fff; box-sizing: border-box; }
		.left { left: 14px; }
		.right { right: 14px; }
		.letter { position: relative; font-family: "Antic Didone", serif; font-size: 96px; line-height: 1; color: #fff; transform: translateY(4px); }
	</style>
</head><body>
	<div class="icon"><div class="ring"></div><div class="dot left"></div><div class="dot right"></div><span class="letter">B</span></div>
</body></html>`;

function dataUrl(file: string, bytes: Buffer) {
	const type = /\.png$/iu.test(file) ? "image/png" : "image/jpeg";
	return `data:${type};base64,${bytes.toString("base64")}`;
}

const browser = await chromium.launch();
try {
	await Promise.all(
		crops.map(async (crop) => {
			const bytes = await readFile(path.join(assets, crop.source));
			const page = await browser.newPage({
				viewport: share,
				deviceScaleFactor: 1,
			});
			await page.setContent(cropPage(crop, dataUrl(crop.source, bytes)));
			await writeFile(
				path.join(assets, crop.output),
				await page.screenshot({ type: "jpeg", quality: 85 }),
			);
			process.stdout.write(`Wrote src/assets/${crop.output}\n`);
		}),
	);

	const page = await browser.newPage({
		viewport: { width: 180, height: 180 },
		deviceScaleFactor: 1,
	});
	await page.setContent(iconPage);
	// document.fonts.check() also says yes when no font is called Antic
	// Didone at all, as when Google Fonts is blocked or offline, and the B
	// then comes out in the fallback serif. So once the page has asked for
	// its fonts, an Antic Didone face has to have loaded.
	const hasFont = await page.evaluate(
		"document.fonts.ready.then(() => [...document.fonts].some((face) => face.family === 'Antic Didone' && face.status === 'loaded'))",
	);
	if (hasFont !== true) {
		throw new Error("Antic Didone didn't load; the icon needs it.");
	}
	await writeFile(
		path.join(root, "public", "apple-touch-icon.png"),
		await page.screenshot({ type: "png" }),
	);
	process.stdout.write("Wrote public/apple-touch-icon.png\n");
} finally {
	await browser.close();
}
