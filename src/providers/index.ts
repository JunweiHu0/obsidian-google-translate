import type { ProviderId, TranslationProvider } from "./base";
import { googleProvider } from "./google";
import { deeplProvider } from "./deepl";
import { microsoftProvider } from "./microsoft";
import { baiduProvider } from "./baidu";
import { youdaoProvider } from "./youdao";
import { openaiProvider } from "./openai";

export * from "./base";

/** All providers, in the order they appear in dropdowns. */
export const PROVIDERS: TranslationProvider[] = [
	googleProvider,
	deeplProvider,
	microsoftProvider,
	baiduProvider,
	youdaoProvider,
	openaiProvider,
];

export function getProvider(id: string): TranslationProvider {
	return PROVIDERS.find((p) => p.id === id) ?? googleProvider;
}

export function isProviderId(id: string): id is ProviderId {
	return PROVIDERS.some((p) => p.id === id);
}
