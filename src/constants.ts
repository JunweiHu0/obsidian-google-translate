export const VIEW_TYPE_TRANSLATION = "google-selection-translation-view";

/** Max bytes Google Cloud Translation v2 accepts in a single request. */
export const GOOGLE_BYTE_LIMIT = 100000;

/** Max number of translations kept in the LRU cache before eviction. */
export const CACHE_MAX_ENTRIES = 500;

/**
 * Human-readable messages for the HTTP status codes the Google endpoint can return.
 * Ported from obsidian-translate's DummyTranslate.base_status_code_lookup.
 */
export const STATUS_CODE_MESSAGES: Record<number, string> = {
	400: "Bad request — check that the API key and languages are valid",
	401: "Unauthenticated request — check your API key",
	403: "Unauthorized request — check your API key or free quota",
	408: "Request timed out, try again later",
	413: "Selection too large, reduce the amount of text",
	429: "Exceeded rate limit, try again later",
	456: "Character quota exceeded",
	500: "Google internal server error, try again later",
	503: "Google translation service unavailable, try again later",
};

/**
 * Curated list of languages supported by Google Translate.
 * `auto` is offered only as a source language (let Google detect).
 */
export const LANGUAGES: Record<string, string> = {
	auto: "Detect language",
	af: "Afrikaans",
	ar: "Arabic",
	bg: "Bulgarian",
	bn: "Bengali",
	ca: "Catalan",
	cs: "Czech",
	da: "Danish",
	de: "German",
	el: "Greek",
	en: "English",
	es: "Spanish",
	et: "Estonian",
	fa: "Persian",
	fi: "Finnish",
	fr: "French",
	gu: "Gujarati",
	he: "Hebrew",
	hi: "Hindi",
	hr: "Croatian",
	hu: "Hungarian",
	id: "Indonesian",
	it: "Italian",
	ja: "Japanese",
	kn: "Kannada",
	ko: "Korean",
	lt: "Lithuanian",
	lv: "Latvian",
	ml: "Malayalam",
	mr: "Marathi",
	ms: "Malay",
	nl: "Dutch",
	no: "Norwegian",
	pa: "Punjabi",
	pl: "Polish",
	pt: "Portuguese",
	ro: "Romanian",
	ru: "Russian",
	sk: "Slovak",
	sl: "Slovenian",
	sr: "Serbian",
	sv: "Swedish",
	sw: "Swahili",
	ta: "Tamil",
	te: "Telugu",
	th: "Thai",
	tr: "Turkish",
	uk: "Ukrainian",
	ur: "Urdu",
	vi: "Vietnamese",
	"zh-CN": "Chinese (Simplified)",
	"zh-TW": "Chinese (Traditional)",
};

export function languageName(code: string | undefined): string {
	if (!code) return "";
	return LANGUAGES[code] ?? code;
}
