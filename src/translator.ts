import { requestUrl } from "obsidian";
import { GOOGLE_BYTE_LIMIT, STATUS_CODE_MESSAGES } from "./constants";

export interface TranslationResult {
	/** HTTP status code (200 on success). */
	status_code: number;
	/** Translated text, present when status_code === 200. */
	translation?: string;
	/** Source language Google detected (only when source was "auto"). */
	detected_language?: string;
	/** Human-readable error, present when something went wrong. */
	message?: string;
}

interface GoogleResponse {
	data?: {
		translations: Array<{
			translatedText: string;
			detectedSourceLanguage?: string;
		}>;
	};
	error?: {
		code: number;
		message: string;
	};
}

/**
 * Thin wrapper around Google Cloud Translation API v2.
 * Ported from obsidian-translate's GoogleTranslate handler, trimmed to the
 * single translate call this plugin needs.
 */
export class GoogleTranslator {
	constructor(private api_key: string) {}

	setApiKey(api_key: string): void {
		this.api_key = api_key;
	}

	/**
	 * Check whether a key can reach Google, using the lightweight /languages
	 * endpoint so it does not consume translation character quota.
	 */
	async validate(api_key?: string): Promise<{ ok: boolean; message: string }> {
		const key = api_key ?? this.api_key;
		if (!key) return { ok: false, message: "No API key set" };

		let response;
		try {
			response = await requestUrl({
				throw: false,
				url: "https://translation.googleapis.com/language/translate/v2/languages?" +
					new URLSearchParams({ key, target: "en", model: "nmt" }).toString(),
				headers: { "Content-Type": "application/json", "Accept": "application/json" },
			});
		} catch {
			return { ok: false, message: "Network error — could not reach Google" };
		}

		if (response.status === 200) return { ok: true, message: "Connection successful" };

		let data: GoogleResponse = {};
		try {
			data = response.json as GoogleResponse;
		} catch { /* ignore non-JSON error body */ }
		return {
			ok: false,
			message: data.error?.message ?? STATUS_CODE_MESSAGES[response.status] ??
				`Error (status ${response.status})`,
		};
	}

	async translate(text: string, from: string, to: string): Promise<TranslationResult> {
		if (!this.api_key)
			return { status_code: 400, message: "No API key set — open the plugin settings to add one" };
		if (!text.trim())
			return { status_code: 400, message: "Selection is empty" };

		// Google rejects anything past its byte limit; clip to a UTF-8-safe boundary.
		if (new Blob([text]).size > GOOGLE_BYTE_LIMIT)
			text = clampToBytes(text, GOOGLE_BYTE_LIMIT);

		let response;
		try {
			response = await requestUrl({
				throw: false,
				method: "POST",
				url: "https://translation.googleapis.com/language/translate/v2?" +
					new URLSearchParams({ key: this.api_key }).toString(),
				headers: {
					"Content-Type": "application/json",
					"Accept": "application/json",
				},
				body: JSON.stringify({
					q: text,
					source: from === "auto" ? undefined : from,
					target: to,
					format: "text",
					model: "nmt",
				}),
			});
		} catch {
			return { status_code: 503, message: "Network error — could not reach Google" };
		}

		let data: GoogleResponse;
		try {
			data = response.json as GoogleResponse;
		} catch {
			data = {};
		}

		if (response.status !== 200 || !data.data) {
			return {
				status_code: response.status,
				message: data.error?.message ?? STATUS_CODE_MESSAGES[response.status] ??
					`Unexpected error (status ${response.status})`,
			};
		}

		const result = data.data.translations[0];
		return {
			status_code: 200,
			translation: result.translatedText,
			detected_language: from === "auto" ? result.detectedSourceLanguage : undefined,
		};
	}
}

/** Characters for which line joins should NOT insert a space (CJK scripts). */
function isCJK(ch: string): boolean {
	// CJK ideographs (U+3000-U+9FFF, which subsumes hiragana/katakana) and
	// full/half-width forms (U+FF00-U+FFEF). Uses char codes so the source
	// contains no irregular (ideographic) whitespace.
	const c = ch.charCodeAt(0);
	return (c >= 0x3000 && c <= 0x9fff) || (c >= 0xff00 && c <= 0xffef);
}

/** A line ending a sentence (optionally followed by closing quotes/brackets). */
const TERMINAL_PUNCT = /[.!?。！？…]["'”’»)\]]*$/;
/** A line that starts a list item, heading, or numbered entry. */
const LIST_MARKER = /^\s*([-*+•]|\d+[.)]|#{1,6}\s)/;

/**
 * Collapse the hard line breaks that wrapped paragraphs in PDFs/papers leave
 * behind, while preserving genuine paragraph boundaries.
 *
 * Source text from papers separates both wrapped lines AND paragraphs with a
 * single "\n", so a newline is ambiguous. We classify each one heuristically:
 *
 * - blank line                              -> paragraph break
 * - next line is a list/heading marker      -> paragraph break
 * - prev line ends a sentence AND is short  -> paragraph break (didn't fill the
 *   column, so the break was intentional)
 * - otherwise                               -> soft wrap, join (no space in CJK)
 *
 * Hyphenated wraps ("transla-\ntion") are stitched back together.
 */
export function normalizeText(text: string): string {
	const rawLines = text.split("\n");

	// Estimate the column width from the widest line; wrapped lines cluster near
	// it, while a paragraph's final line is noticeably shorter.
	const widths = rawLines.map((l) => l.trim().length).filter((n) => n > 0);
	const colWidth = widths.length ? Math.max(...widths) : 0;
	const shortThreshold = colWidth * 0.75;

	let result = "";
	let prevLine = ""; // previous non-empty physical line (trimmed)
	let afterBreak = true; // at the start of a paragraph

	for (let i = 0; i < rawLines.length; i++) {
		const line = rawLines[i].trim();

		if (line === "") {
			if (result && !result.endsWith("\n\n")) result += "\n\n";
			afterBreak = true;
			continue;
		}

		if (afterBreak) {
			result += line;
			prevLine = line;
			afterBreak = false;
			continue;
		}

		// Hyphenated wrap: drop the trailing hyphen and glue the halves together.
		if (/\w-$/.test(prevLine) && /^\w/.test(line)) {
			result = result.slice(0, -1) + line;
			prevLine = line;
			continue;
		}

		const isParagraphBreak = LIST_MARKER.test(rawLines[i]) ||
			(TERMINAL_PUNCT.test(prevLine) && prevLine.length < shortThreshold);

		if (isParagraphBreak) {
			result += "\n\n" + line;
		} else {
			const prevChar = result[result.length - 1];
			result += (isCJK(prevChar) && isCJK(line[0])) ? line : " " + line;
		}
		prevLine = line;
	}

	return result.trim();
}

/** Truncate a string so its UTF-8 byte length does not exceed `limit`. */
function clampToBytes(text: string, limit: number): string {
	let bytes = 0;
	let i = 0;
	for (; i < text.length; i++) {
		bytes += new Blob([text[i]]).size;
		if (bytes > limit) break;
	}
	return text.slice(0, i);
}
