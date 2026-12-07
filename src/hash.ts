/**
 * Small hashing helpers for providers that sign their requests.
 * MD5 is implemented here because Web Crypto does not offer it; SHA-256 uses
 * Web Crypto, which is available on both desktop and mobile Obsidian.
 */

const MD5_S = [
	7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
	5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
	4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
	6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K: number[] = [];
for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

/** Hex MD5 of the UTF-8 encoding of `input`. */
export function md5(input: string): string {
	const bytes = new TextEncoder().encode(input);
	const len = bytes.length;
	const nBlocks = ((len + 8) >>> 6) + 1;
	const words = new Uint32Array(nBlocks * 16);
	for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
	words[len >> 2] |= 0x80 << ((len % 4) * 8);
	words[nBlocks * 16 - 2] = (len * 8) >>> 0;
	words[nBlocks * 16 - 1] = Math.floor(len / 0x20000000);

	let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
	for (let block = 0; block < nBlocks; block++) {
		const off = block * 16;
		let a = a0, b = b0, c = c0, d = d0;
		for (let i = 0; i < 64; i++) {
			let f: number, g: number;
			if (i < 16) { f = (b & c) | (~b & d); g = i; }
			else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
			else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
			else { f = c ^ (b | ~d); g = (7 * i) % 16; }
			f = (f + a + MD5_K[i] + words[off + g]) >>> 0;
			a = d;
			d = c;
			c = b;
			b = (b + ((f << MD5_S[i]) | (f >>> (32 - MD5_S[i])))) >>> 0;
		}
		a0 = (a0 + a) >>> 0;
		b0 = (b0 + b) >>> 0;
		c0 = (c0 + c) >>> 0;
		d0 = (d0 + d) >>> 0;
	}

	let hex = "";
	for (const w of [a0, b0, c0, d0])
		for (let j = 0; j < 4; j++) hex += ((w >>> (8 * j)) & 0xff).toString(16).padStart(2, "0");
	return hex;
}

/** Hex SHA-256 of the UTF-8 encoding of `input`. */
export async function sha256(input: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
	return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Base64 HMAC-SHA1 of `message` keyed with `key` (both UTF-8). */
export async function hmacSha1Base64(key: string, message: string): Promise<string> {
	const enc = new TextEncoder();
	const cryptoKey = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
	const sig = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(message)));
	let binary = "";
	for (const b of sig) binary += String.fromCharCode(b);
	return btoa(binary);
}
