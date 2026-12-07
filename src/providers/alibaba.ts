import { requestUrl } from "obsidian";
import { hmacSha1Base64 } from "../hash";
import { invert, makeSalt, networkError, readJson, statusMessage, type TranslationProvider } from "./base";

interface AlibabaResponse {
	Code: string | number;
	Message: string;
	Data: { Translated: string; DetectedLanguage?: string };
}

const SERVICE = "Alibaba Cloud";
const ENDPOINT = "https://mt.cn-hangzhou.aliyuncs.com/";

const CODE_MAP: Record<string, string> = {
	"zh-CN": "zh",
	"zh-TW": "zh-tw",
};
const REVERSE_MAP = invert(CODE_MAP);

/** RFC 3986 encoding as Alibaba Cloud's RPC signature requires. */
function percentEncode(value: string): string {
	return encodeURIComponent(value).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

/** Alibaba Cloud RPC signature v1 (HMAC-SHA1) over the sorted parameters. */
async function sign(params: Record<string, string>, secret: string): Promise<string> {
	const canonical = Object.keys(params).sort()
		.map((k) => `${percentEncode(k)}=${percentEncode(params[k])}`)
		.join("&");
	const stringToSign = `POST&${percentEncode("/")}&${percentEncode(canonical)}`;
	return hmacSha1Base64(`${secret}&`, stringToSign);
}

export const alibabaProvider: TranslationProvider = {
	id: "alibaba",
	name: "Alibaba Cloud (阿里云机器翻译)",
	description: "Alibaba Cloud console → enable 机器翻译 → RAM AccessKey (needs AliyunMTFullAccess).",
	byteLimit: 5000,
	fields: [
		{ key: "alibaba_access_key_id", name: "AccessKey ID", desc: "Alibaba Cloud AccessKey ID." },
		{ key: "alibaba_access_key_secret", name: "AccessKey secret", desc: "Secret paired with the AccessKey ID.", secret: true },
	],

	async translate(text, from, to, settings) {
		const id = settings.alibaba_access_key_id;
		const secret = settings.alibaba_access_key_secret;
		if (!id || !secret)
			return { status_code: 400, message: "Alibaba Cloud AccessKey missing — open the plugin settings to add it" };

		const params: Record<string, string> = {
			Action: "TranslateGeneral",
			Version: "2018-10-12",
			Format: "JSON",
			AccessKeyId: id,
			SignatureMethod: "HMAC-SHA1",
			SignatureVersion: "1.0",
			SignatureNonce: makeSalt(),
			Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
			FormatType: "text",
			Scene: "general",
			SourceLanguage: from === "auto" ? "auto" : CODE_MAP[from] ?? from,
			TargetLanguage: CODE_MAP[to] ?? to,
			SourceText: text,
		};
		params.Signature = await sign(params, secret);

		let response;
		try {
			response = await requestUrl({
				throw: false,
				method: "POST",
				url: ENDPOINT,
				contentType: "application/x-www-form-urlencoded",
				body: Object.keys(params).map((k) => `${percentEncode(k)}=${percentEncode(params[k])}`).join("&"),
			});
		} catch {
			return networkError(SERVICE);
		}

		const data = readJson<AlibabaResponse>(response);
		const translated = data.Data?.Translated;
		if (response.status !== 200 || String(data.Code) !== "200" || typeof translated !== "string") {
			return {
				status_code: response.status === 200 ? 400 : response.status,
				message: data.Message ? `Alibaba: ${data.Message}${data.Code ? ` (${data.Code})` : ""}` : statusMessage(response.status, SERVICE),
			};
		}
		const detected = data.Data?.DetectedLanguage;
		return {
			status_code: 200,
			translation: translated,
			detected_language: from === "auto" && detected ? REVERSE_MAP[detected] ?? detected : undefined,
		};
	},
};
