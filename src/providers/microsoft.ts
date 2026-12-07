import { requestUrl } from "obsidian";
import { invert, networkError, readJson, statusMessage, type TranslationProvider } from "./base";

interface AzureItem {
	detectedLanguage?: { language: string; score: number };
	translations: Array<{ text: string; to: string }>;
}

interface AzureError {
	error: { code: number; message: string };
}

const SERVICE = "Microsoft Translator";

const CODE_MAP: Record<string, string> = {
	"zh-CN": "zh-Hans",
	"zh-TW": "zh-Hant",
	"no": "nb",
};
const REVERSE_MAP = invert(CODE_MAP);

export const microsoftProvider: TranslationProvider = {
	id: "microsoft",
	name: "Microsoft Translator (Azure)",
	description: "Azure Portal → create a Translator resource → Keys and Endpoint.",
	byteLimit: 50000,
	fields: [
		{ key: "azure_key", name: "Azure Translator key", desc: "Key 1 or Key 2 of your Translator resource.", secret: true },
		{
			key: "azure_region",
			name: "Azure region",
			desc: "Location/region of the resource (e.g. eastasia). Leave empty for a global resource.",
			placeholder: "eastasia",
			optional: true,
		},
	],

	async translate(text, from, to, settings) {
		if (!settings.azure_key)
			return { status_code: 400, message: "No Azure Translator key set — open the plugin settings to add one" };

		const params = new URLSearchParams({ "api-version": "3.0", to: CODE_MAP[to] ?? to });
		if (from !== "auto") params.set("from", CODE_MAP[from] ?? from);

		const headers: Record<string, string> = {
			"Ocp-Apim-Subscription-Key": settings.azure_key,
			"Content-Type": "application/json",
		};
		if (settings.azure_region) headers["Ocp-Apim-Subscription-Region"] = settings.azure_region;

		let response;
		try {
			response = await requestUrl({
				throw: false,
				method: "POST",
				url: `https://api.cognitive.microsofttranslator.com/translate?${params.toString()}`,
				headers,
				body: JSON.stringify([{ Text: text }]),
			});
		} catch {
			return networkError(SERVICE);
		}

		let items: AzureItem[] | undefined;
		try {
			const json: unknown = response.json;
			if (Array.isArray(json)) items = json as AzureItem[];
		} catch { /* non-JSON body */ }

		const result = items?.[0]?.translations?.[0];
		if (response.status !== 200 || !result) {
			const data = readJson<AzureError>(response);
			return {
				status_code: response.status === 200 ? 500 : response.status,
				message: data.error?.message ? `Microsoft: ${data.error.message}` : statusMessage(response.status, SERVICE),
			};
		}
		const detected = items?.[0]?.detectedLanguage?.language;
		return {
			status_code: 200,
			translation: result.text,
			detected_language: from === "auto" && detected ? REVERSE_MAP[detected] ?? detected : undefined,
		};
	},
};
