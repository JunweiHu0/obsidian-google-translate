import { requestUrl } from "obsidian";
import { md5 } from "../hash";
import { formBody, invert, makeSalt, networkError, readJson, statusMessage, type TranslationProvider } from "./base";

interface BaiduResponse {
	from: string;
	to: string;
	trans_result: Array<{ src: string; dst: string }>;
	error_code: string;
	error_msg: string;
}

const SERVICE = "Baidu Translate";

/** Baidu uses its own language codes for many languages. */
const CODE_MAP: Record<string, string> = {
	"zh-CN": "zh",
	"zh-TW": "cht",
	"ja": "jp",
	"ko": "kor",
	"fr": "fra",
	"es": "spa",
	"ar": "ara",
	"bg": "bul",
	"et": "est",
	"da": "dan",
	"fi": "fin",
	"ro": "rom",
	"sl": "slo",
	"sv": "swe",
	"vi": "vie",
};
const REVERSE_MAP = invert(CODE_MAP);

const ERROR_MESSAGES: Record<string, string> = {
	"52001": "Request timed out, try again later",
	"52002": "Baidu system error, try again later",
	"52003": "Unauthorized — check your APP ID",
	"54000": "Required parameter missing",
	"54001": "Invalid signature — check your secret key",
	"54003": "Access frequency limited, slow down",
	"54004": "Insufficient account balance",
	"54005": "Long query requests too frequent, slow down",
	"58000": "Client IP not allowed — check the IP whitelist in the Baidu console",
	"58001": "Target language not supported",
	"58002": "Service is turned off in the Baidu console",
	"90107": "Certification not passed or not effective",
};

/**
 * Baidu splits input on newlines and returns one result per non-empty line.
 * Put results back into the non-empty slots so blank lines (paragraph breaks) survive.
 */
function rebuild(input: string, results: string[]): string {
	const lines = input.split("\n");
	const nonEmpty = lines.filter((l) => l.trim() !== "").length;
	if (nonEmpty !== results.length) return results.join("\n");
	let r = 0;
	return lines.map((l) => (l.trim() === "" ? "" : results[r++])).join("\n");
}

export const baiduProvider: TranslationProvider = {
	id: "baidu",
	name: "Baidu Translate (百度翻译)",
	description: "fanyi-api.baidu.com → 管理控制台 → 开发者信息 (APP ID and secret key).",
	byteLimit: 6000,
	fields: [
		{ key: "baidu_app_id", name: "Baidu APP ID", desc: "APP ID from the Baidu Translate developer console.", placeholder: "2015063000000001" },
		{ key: "baidu_secret", name: "Baidu secret key", desc: "Secret key (密钥) paired with the APP ID.", secret: true },
	],

	async translate(text, from, to, settings) {
		const appid = settings.baidu_app_id;
		const secret = settings.baidu_secret;
		if (!appid || !secret)
			return { status_code: 400, message: "Baidu APP ID or secret key missing — open the plugin settings to add them" };

		const salt = makeSalt();
		let response;
		try {
			response = await requestUrl({
				throw: false,
				method: "POST",
				url: "https://fanyi-api.baidu.com/api/trans/vip/translate",
				contentType: "application/x-www-form-urlencoded",
				body: formBody({
					q: text,
					from: from === "auto" ? "auto" : CODE_MAP[from] ?? from,
					to: CODE_MAP[to] ?? to,
					appid,
					salt,
					sign: md5(appid + text + salt + secret),
				}),
			});
		} catch {
			return networkError(SERVICE);
		}

		const data = readJson<BaiduResponse>(response);
		if (response.status !== 200) return { status_code: response.status, message: statusMessage(response.status, SERVICE) };
		if (data.error_code && data.error_code !== "52000") {
			return {
				status_code: 400,
				message: `Baidu: ${ERROR_MESSAGES[data.error_code] ?? data.error_msg ?? "error"} (${data.error_code})`,
			};
		}
		if (!data.trans_result?.length) return { status_code: 500, message: "Baidu returned no translation" };

		return {
			status_code: 200,
			translation: rebuild(text, data.trans_result.map((r) => r.dst)),
			detected_language: from === "auto" && data.from ? REVERSE_MAP[data.from] ?? data.from : undefined,
		};
	},
};
