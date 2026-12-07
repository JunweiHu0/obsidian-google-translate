import { requestUrl } from "obsidian";
import { sha256 } from "../hash";
import { formBody, invert, makeSalt, networkError, readJson, statusMessage, type TranslationProvider } from "./base";

interface YoudaoResponse {
	errorCode: string;
	translation: string[];
	/** Language pair such as "en2zh-CHS". */
	l: string;
}

const SERVICE = "Youdao";

const CODE_MAP: Record<string, string> = {
	"zh-CN": "zh-CHS",
	"zh-TW": "zh-CHT",
};
const REVERSE_MAP = invert(CODE_MAP);

const ERROR_MESSAGES: Record<string, string> = {
	"101": "Required parameter missing",
	"102": "Unsupported language",
	"103": "Text too long",
	"108": "Invalid app key — check your Youdao app ID",
	"110": "No valid instance bound to this app — enable Text Translation for it in the Youdao console",
	"111": "Invalid developer account",
	"202": "Invalid signature — check your app secret",
	"206": "Invalid timestamp — check your system clock",
	"207": "Replayed request, try again",
	"401": "Account overdue — top up your Youdao balance",
	"411": "Access frequency limited, slow down",
};

/** Youdao v3 signing input: whole text if short, else first 10 + length + last 10 chars. */
function truncate(q: string): string {
	const chars = Array.from(q);
	const len = chars.length;
	return len <= 20 ? q : chars.slice(0, 10).join("") + len + chars.slice(len - 10).join("");
}

export const youdaoProvider: TranslationProvider = {
	id: "youdao",
	name: "NetEase Youdao (网易有道智云)",
	description: "ai.youdao.com → 创建应用 (enable 文本翻译) → 应用ID and 应用密钥.",
	byteLimit: 5000,
	fields: [
		{ key: "youdao_app_key", name: "Youdao app ID", desc: "应用ID (appKey) from the Youdao AI console." },
		{ key: "youdao_secret", name: "Youdao app secret", desc: "应用密钥 paired with the app ID.", secret: true },
	],

	async translate(text, from, to, settings) {
		const appKey = settings.youdao_app_key;
		const secret = settings.youdao_secret;
		if (!appKey || !secret)
			return { status_code: 400, message: "Youdao app ID or secret missing — open the plugin settings to add them" };

		const salt = makeSalt();
		const curtime = String(Math.floor(Date.now() / 1000));
		const sign = await sha256(appKey + truncate(text) + salt + curtime + secret);

		let response;
		try {
			response = await requestUrl({
				throw: false,
				method: "POST",
				url: "https://openapi.youdao.com/api",
				contentType: "application/x-www-form-urlencoded",
				body: formBody({
					q: text,
					from: from === "auto" ? "auto" : CODE_MAP[from] ?? from,
					to: CODE_MAP[to] ?? to,
					appKey,
					salt,
					sign,
					signType: "v3",
					curtime,
				}),
			});
		} catch {
			return networkError(SERVICE);
		}

		const data = readJson<YoudaoResponse>(response);
		if (response.status !== 200) return { status_code: response.status, message: statusMessage(response.status, SERVICE) };
		if (data.errorCode !== "0") {
			const code = data.errorCode ?? "?";
			return { status_code: 400, message: `Youdao: ${ERROR_MESSAGES[code] ?? "error"} (${code})` };
		}
		if (!data.translation?.length) return { status_code: 500, message: "Youdao returned no translation" };

		const detected = data.l?.split("2")[0];
		return {
			status_code: 200,
			translation: data.translation.join("\n"),
			detected_language: from === "auto" && detected ? REVERSE_MAP[detected] ?? detected : undefined,
		};
	},
};
