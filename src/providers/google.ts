import { requestUrl } from "obsidian";
import { networkError, readJson, statusMessage, type TranslationProvider } from "./base";

interface GoogleResponse {
	data: {
		translations: Array<{ translatedText: string; detectedSourceLanguage?: string }>;
	};
	error: { code: number; message: string };
}

const SERVICE = "Google";

/**
 * Google Cloud Translation API v2.
 * Request logic adapted from obsidian-translate's GoogleTranslate handler.
 */
export const googleProvider: TranslationProvider = {
	id: "google",
	name: "Google Cloud Translation",
	description: "Google Cloud Console → enable the Cloud Translation API → create an API key.",
	byteLimit: 100000,
	fields: [
		{ key: "api_key", name: "Google API key", desc: "Google Cloud Translation API key.", placeholder: "AIza…", secret: true },
	],

	// The /languages endpoint does not consume translation character quota.
	async validate(settings) {
		const key = settings.api_key;
		if (!key) return { ok: false, message: "No API key set" };
		let response;
		try {
			response = await requestUrl({
				throw: false,
				url: "https://translation.googleapis.com/language/translate/v2/languages?" +
					new URLSearchParams({ key, target: "en", model: "nmt" }).toString(),
				headers: { "Accept": "application/json" },
			});
		} catch {
			return { ok: false, message: "Network error — could not reach Google" };
		}
		if (response.status === 200) return { ok: true, message: "Connection successful" };
		const data = readJson<GoogleResponse>(response);
		return { ok: false, message: data.error?.message ?? statusMessage(response.status, SERVICE) };
	},

	async translate(text, from, to, settings) {
		if (!settings.api_key)
			return { status_code: 400, message: "No Google API key set — open the plugin settings to add one" };

		let response;
		try {
			response = await requestUrl({
				throw: false,
				method: "POST",
				url: "https://translation.googleapis.com/language/translate/v2?" +
					new URLSearchParams({ key: settings.api_key }).toString(),
				headers: { "Content-Type": "application/json", "Accept": "application/json" },
				body: JSON.stringify({
					q: text,
					source: from === "auto" ? undefined : from,
					target: to,
					format: "text",
					model: "nmt",
				}),
			});
		} catch {
			return networkError(SERVICE);
		}

		const data = readJson<GoogleResponse>(response);
		const result = data.data?.translations?.[0];
		if (response.status !== 200 || !result) {
			return {
				status_code: response.status === 200 ? 500 : response.status,
				message: data.error?.message ?? statusMessage(response.status, SERVICE),
			};
		}
		return {
			status_code: 200,
			translation: result.translatedText,
			detected_language: from === "auto" ? result.detectedSourceLanguage : undefined,
		};
	},
};
