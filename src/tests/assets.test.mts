import { expect, test } from "vitest";

import { readFileSync } from "node:fs";

/** A JPEG's size, read from its start-of-frame marker. */
function jpegSize(bytes: Buffer) {
	let offset = 2;
	while (offset + 9 < bytes.length) {
		const marker = bytes.readUInt16BE(offset);
		const isFrame =
			marker >= 0xff_c0 &&
			marker <= 0xff_cf &&
			![0xff_c4, 0xff_c8, 0xff_cc].includes(marker);
		if (isFrame) {
			return {
				width: bytes.readUInt16BE(offset + 7),
				height: bytes.readUInt16BE(offset + 5),
			};
		}
		offset += 2 + bytes.readUInt16BE(offset + 2);
	}
	return undefined;
}

/** A PNG's size, from its header. */
function pngSize(bytes: Buffer) {
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function file(path: string) {
	return readFileSync(new URL(`../../${path}`, import.meta.url));
}

// Link previews are 1200 by 630; the tags say so, so the files must be.
// scripts/shareImages.mts makes them.
test.each([
	"src/assets/share-home.jpg",
	"src/assets/share-bare-skin.jpg",
	"src/assets/share-cherry-glow.jpg",
])("%s is 1200 by 630", (path) => {
	expect(jpegSize(file(path))).toEqual({ width: 1200, height: 630 });
});

test("the home-screen icon is 180 by 180", () => {
	expect(pngSize(file("public/apple-touch-icon.png"))).toEqual({
		width: 180,
		height: 180,
	});
});
