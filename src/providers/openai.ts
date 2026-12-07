import { requestUrl } from "obsidian";
import { languageName } from "../constants";
import { networkError, readJson, statusMessage, type TranslationProvider, type TranslationResult } from "./base";

interface ChatResponse {
	choices: Array<{ message: { content: string | null } }>;
	error: { message: string } | string;
}

export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";

function endpoint(baseUrl: string): string {
	const base = (baseUrl || DEFAULT_OPENAI_BASE_URL).trim().replace(/\/+$/, "");
	return base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
}

/** Deliberately short: fewer prompt tokens, and the model only echoes the translation. */
function prompt(to: string): string {
	return `Translate into ${languageName(to)}. Output only the translation.`;
}

/** Reasoning models sometimes prepend their chain of thought; drop it. */
function stripThinking(content: string): string {
	return content.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** Translate with any OpenAI-compatible /chat/completions endpoint. */
export async function chatTranslate(
	text: string, to: string, baseUrl: string, apiKey: string, model: string, service: string,
): Promise<TranslationResult> {
	model = model.trim();
	if (!model) return { status_code: 400, message: "No model set — open the plugin settings to choose one" };

	const headers: Record<string, string> = { "Content-Type": "application/json" };
	if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

	let response;
	try {
		response = await requestUrl({
			throw: false,
			method: "POST",
			url: endpoint(baseUrl),
			headers,
			body: JSON.stringify({
				model,
				temperature: 0,
				stream: false,
				messages: [
					{ role: "system", content: prompt(to) },
					{ role: "user", content: text },
				],
			}),
		});
	} catch {
		return networkError(service);
	}

	const data = readJson<ChatResponse>(response);
	const content = data.choices?.[0]?.message?.content;
	if (response.status !== 200 || typeof content !== "string") {
		const err = data.error;
		const detail = typeof err === "string" ? err : err?.message;
		return {
			status_code: response.status === 200 ? 500 : response.status,
			message: detail ? `${service}: ${detail}` : statusMessage(response.status, service),
		};
	}
	return { status_code: 200, translation: stripThinking(content) };
}

export const openaiProvider: TranslationProvider = {
	id: "openai",
	name: "OpenAI-compatible LLM",
	description: "Any OpenAI-compatible chat API: OpenAI, Qwen (DashScope), Moonshot, OpenRouter, a local Ollama/LM Studio, …",
	fields: [
		{
			key: "openai_base_url",
			name: "API base URL",
			desc: "e.g. https://api.openai.com/v1 · http://localhost:11434/v1 (Ollama).",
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
			desc: "Model name as the endpoint expects it, e.g. gpt-4o-mini, qwen-plus, llama3.",
			placeholder: "gpt-4o-mini",
		},
	],

	translate(text, _from, to, s) {
		return chatTranslate(text, to, s.openai_base_url, s.openai_api_key, s.openai_model, "LLM");
	},
};
