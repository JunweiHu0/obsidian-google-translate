import type { RequestUrlResponse } from "obsidian";
import type { PluginSettings } from "../settings";
import { STATUS_CODE_MESSAGES } from "../constants";

export type ProviderId = "google" | "deepl" | "microsoft" | "baidu" | "youdao" | "alibaba" | "deepseek" | "openai";

export interface TranslationResult {
	/** HTTP-like status code (200 on success). */
	status_code: number;
	/** Translated text, present when status_code === 200. */
	translation?: string;
	/** Source language the service detected (only when source was "auto"), as a plugin language code. */
	detected_language?: string;
	/** Human-readable error, present when something went wrong. */
	message?: string;
}

export interface ValidationResult {
	ok: boolean;
	message: string;
}

/** Settings keys that hold provider credentials / options (all strings). */
export type ProviderSettingKey = {
	[K in keyof PluginSettings]: string extends PluginSettings[K] ? K : never;
}[keyof PluginSettings];

/** One text input shown in the settings tab for a provider. */
export interface ProviderField {
	key: ProviderSettingKey;
	name: string;
	desc: string;
	placeholder?: string;
	/** Render as a password field. */
	secret?: boolean;
	/** Leave empty allowed. */
	optional?: boolean;
}

export interface TranslationProvider {
	id: ProviderId;
	/** Display name in dropdowns. */
	name: string;
	/** Short hint shown under the provider dropdown (where to get credentials). */
	description: string;
	fields: ProviderField[];
	/** Max UTF-8 bytes per request; longer selections are clipped. */
	byteLimit?: number;
	translate(text: string, from: string, to: string, settings: PluginSettings): Promise<TranslationResult>;
	/** Check credentials. Defaults to translating a short test string. */
	validate?(settings: PluginSettings): Promise<ValidationResult>;
}

/** Parse a response body as JSON, returning `{}` for non-JSON bodies. */
export function readJson<T>(response: RequestUrlResponse): Partial<T> {
	try {
		return (response.json ?? {}) as Partial<T>;
	} catch {
		return {};
	}
}

/** Generic message for a failed HTTP status. */
export function statusMessage(status: number, service: string): string {
	return STATUS_CODE_MESSAGES[status]?.replace("{service}", service) ?? `${service} error (status ${status})`;
}

export function networkError(service: string): TranslationResult {
	return { status_code: 503, message: `Network error — could not reach ${service}` };
}

/** Build an `application/x-www-form-urlencoded` body. */
export function formBody(params: Record<string, string>): string {
	return new URLSearchParams(params).toString();
}

/** Random numeric salt used by signed APIs. */
export function makeSalt(): string {
	return String(Date.now()) + String(Math.floor(Math.random() * 10000));
}

/** Reverse a `plugin code -> provider code` map. */
export function invert(map: Record<string, string>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(map)) if (!(v in out)) out[v] = k;
	return out;
}
