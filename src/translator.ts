import type { PluginSettings } from "./settings";
import { getProvider, type TranslationResult, type ValidationResult } from "./providers";

export type { TranslationResult } from "./providers";

/**
 * Dispatches translate/validate calls to whichever provider is selected in the
 * settings, and applies the shared input checks (empty text, size limits).
 */
export class Translator {
	constructor(private getSettings: () => PluginSettings) {}

	get providerName(): string {
		return getProvider(this.getSettings().provider).name;
	}

	async translate(text: string, from: string, to: string): Promise<TranslationResult> {
		if (!text.trim()) return { status_code: 400, message: "Selection is empty" };

		const settings = this.getSettings();
		const provider = getProvider(settings.provider);

		// Providers reject anything past their size limit; clip to a UTF-8-safe boundary.
		if (provider.byteLimit && new Blob([text]).size > provider.byteLimit)
			text = clampToBytes(text, provider.byteLimit);

		try {
			return await provider.translate(text, from, to, settings);
		} catch (e) {
			return { status_code: 500, message: `${provider.name}: ${e instanceof Error ? e.message : String(e)}` };
		}
	}

	/** Check the current provider's credentials. */
	async validate(): Promise<ValidationResult> {
		const settings = this.getSettings();
		const provider = getProvider(settings.provider);
		if (provider.validate) return provider.validate(settings);

		// Fall back to translating a tiny string.
		const target = settings.target_language === "en" ? "zh-CN" : "en";
		const result = await this.translate("Hello", "auto", target);
		return result.status_code === 200
			? { ok: true, message: `Connection successful — "Hello" → "${result.translation ?? ""}"` }
			: { ok: false, message: result.message ?? `Error (status ${result.status_code})` };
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
