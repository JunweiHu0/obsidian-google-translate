import type { TranslationProvider } from "./base";
import { chatTranslate } from "./openai";

export const DEEPSEEK_BASE_URL = "https://api.deepseek.com";
export const DEFAULT_DEEPSEEK_MODEL = "deepseek-v4.1-flash";

export const deepseekProvider: TranslationProvider = {
	id: "deepseek",
	name: "DeepSeek",
	description: "platform.deepseek.com → API keys.",
	fields: [
		{ key: "deepseek_api_key", name: "DeepSeek API key", desc: "Your DeepSeek API key.", placeholder: "sk-…", secret: true },
		{
			key: "deepseek_model",
			name: "Model",
			desc: `DeepSeek model name. Default: ${DEFAULT_DEEPSEEK_MODEL}.`,
			placeholder: DEFAULT_DEEPSEEK_MODEL,
		},
	],

	translate(text, _from, to, s) {
		if (!s.deepseek_api_key)
			return Promise.resolve({ status_code: 400, message: "No DeepSeek API key set — open the plugin settings to add one" });
		return chatTranslate(text, to, DEEPSEEK_BASE_URL, s.deepseek_api_key, s.deepseek_model || DEFAULT_DEEPSEEK_MODEL, "DeepSeek");
	},
};
