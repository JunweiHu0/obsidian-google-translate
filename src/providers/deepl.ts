import { requestUrl } from "obsidian";
import { networkError, readJson, statusMessage, type TranslationProvider } from "./base";

interface DeepLResponse {
	translations: Array<{ detected_source_language: string; text: string }>;
	message: string;
}

const SERVICE = "DeepL";

/** Target codes DeepL wants that differ from the plugin's codes. */
const TARGET_MAP: Record<string, string> = {
	"en": "EN-US",
	"pt": "PT-BR",
	"zh-CN": "ZH-HANS",
	"zh-TW": "ZH-HANT",
	"no": "NB",
};

/** Source codes DeepL wants that differ from the plugin's codes. */
const SOURCE_MAP: Record<string, string> = {
	"zh-CN": "ZH",
	"zh-TW": "ZH",
	"no": "NB",
};

/** Detected-source codes DeepL returns, mapped back to plugin codes. */
const DETECTED_MAP: Record<string, string> = {
	"ZH": "zh-CN",
	"NB": "no",
};

/** Free-plan keys end in ":fx" and use a different host. */
function baseUrl(key: string): string {
	return key.endsWith(":fx") ? "https://api-free.deepl.com" : "https://api.deepl.com";
}

export const deeplProvider: TranslationProvider = {
	id: "deepl",
	name: "DeepL",
	description: "deepl.com → Account → API keys. Free (\":fx\") and Pro keys both work.",
	byteLimit: 120000,
	fields: [
		{ key: "deepl_api_key", name: "DeepL API key", desc: "Your DeepL authentication key.", placeholder: "xxxxxxxx-xxxx-…:fx", secret: true },
	],

	// /v2/usage checks the key without spending characters.
	async validate(settings) {
		const key = settings.deepl_api_key;
		if (!key) return { ok: false, message: "No API key set" };
		let response;
		try {
			response = await requestUrl({
				throw: false,
				url: `${baseUrl(key)}/v2/usage`,
				headers: { "Authorization": `DeepL-Auth-Key ${key}` },
			});
		} catch {
			return { ok: false, message: "Network error — could not reach DeepL" };
		}
		if (response.status === 200) return { ok: true, message: "Connection successful" };
		const data = readJson<DeepLResponse>(response);
		return { ok: false, message: data.message ?? statusMessage(response.status, SERVICE) };
	},

	async translate(text, from, to, settings) {
		const key = settings.deepl_api_key;
		if (!key) return { status_code: 400, message: "No DeepL API key set — open the plugin settings to add one" };

		const body: Record<string, unknown> = {
			text: [text],
			target_lang: TARGET_MAP[to] ?? to.toUpperCase(),
		};
		if (from !== "auto") body.source_lang = SOURCE_MAP[from] ?? from.toUpperCase();

		let response;
		try {
			response = await requestUrl({
				throw: false,
				method: "POST",
				url: `${baseUrl(key)}/v2/translate`,
				headers: {
					"Authorization": `DeepL-Auth-Key ${key}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(body),
			});
		} catch {
			return networkError(SERVICE);
		}

		const data = readJson<DeepLResponse>(response);
		const result = data.translations?.[0];
		if (response.status !== 200 || !result) {
			return {
				status_code: response.status === 200 ? 500 : response.status,
				message: data.message ? `DeepL: ${data.message}` : statusMessage(response.status, SERVICE),
			};
		}
		const detected = result.detected_source_language;
		return {
			status_code: 200,
			translation: result.text,
			detected_language: from === "auto" && detected
				? DETECTED_MAP[detected] ?? detected.toLowerCase()
				: undefined,
		};
	},
};
