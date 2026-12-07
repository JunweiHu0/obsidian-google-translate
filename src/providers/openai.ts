import { requestUrl } from "obsidian";
import { languageName } from "../constants";
import { networkError, readJson, statusMessage, type TranslationProvider } from "./base";

interface ChatResponse {
	choices: Array<{ message: { content: string | null } }>;
	error: { message: string } | string;
}

const SERVICE = "the LLM endpoint";

export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";

function endpoint(baseUrl: string): string {
	const base = (baseUrl || DEFAULT_OPENAI_BASE_URL).trim().replace(/\/+$/, "");
	return base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
}

function systemPrompt(from: string, to: string): string {
	const source = from === "auto" ? "" : ` The text is written in ${languageName(from)}.`;
	return `You are a professional translator. Translate the user's text into ${languageName(to)}.${source} ` +
		"Output only the translation, preserving paragraphs, line breaks and Markdown formatting. " +
		"Do not add explanations, notes, quotes or the original text. " +
		"If the text is already in the target language, return it unchanged.";
}

/** Reasoning models sometimes prepend their chain of thought; drop it. */
function stripThinking(content: string): string {
	return content.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

export const openaiProvider: TranslationProvider = {
	id: "openai",
	name: "OpenAI-compatible LLM",
	description: "Any OpenAI-compatible chat API: OpenAI, DeepSeek, Qwen (DashScope), Moonshot, OpenRouter, a local Ollama/LM Studio, …",
	fields: [
		{
			key: "openai_base_url",
			name: "API base URL",
			desc: "e.g. https://api.openai.com/v1 · https://api.deepseek.com/v1 · http://localhost:11434/v1 (Ollama).",
			placeholder: DEFAULT_OPENAI_BASE_URL,
		},
		{
			key: "openai_api_key",
			name: "API key",
			desc: "Sent as a Bearer token. Can be left empty for local servers that don't need one.",
			secret: true,
			optional: true,
		},
		{
			key: "openai_model",
			name: "Model",
			desc: "Model name as the endpoint expects it, e.g. gpt-4o-mini, deepseek-chat, qwen-plus, llama3.",
			placeholder: "gpt-4o-mini",
		},
	],

	async translate(text, from, to, settings) {
		const model = settings.openai_model.trim();
		if (!model) return { status_code: 400, message: "No model set — open the plugin settings to choose one" };

		const headers: Record<string, string> = { "Content-Type": "application/json" };
		if (settings.openai_api_key) headers["Authorization"] = `Bearer ${settings.openai_api_key}`;

		let response;
		try {
			response = await requestUrl({
				throw: false,
				method: "POST",
				url: endpoint(settings.openai_base_url),
				headers,
				body: JSON.stringify({
					model,
					temperature: 0,
					stream: false,
					messages: [
						{ role: "system", content: systemPrompt(from, to) },
						{ role: "user", content: text },
					],
				}),
			});
		} catch {
			return networkError(SERVICE);
		}

		const data = readJson<ChatResponse>(response);
		const content = data.choices?.[0]?.message?.content;
		if (response.status !== 200 || typeof content !== "string") {
			const err = data.error;
			const detail = typeof err === "string" ? err : err?.message;
			return {
				status_code: response.status === 200 ? 500 : response.status,
				message: detail ? `LLM: ${detail}` : statusMessage(response.status, "LLM"),
			};
		}
		return { status_code: 200, translation: stripThinking(content) };
	},
};
