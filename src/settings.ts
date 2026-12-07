import { App, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import type GoogleTranslatePlugin from "./main";
import { LANGUAGES } from "./constants";
import { getProvider, PROVIDERS, type ProviderId } from "./providers";

export interface PluginSettings {
	/** Which translation service to use. */
	provider: ProviderId;
	/** Google Cloud Translation API key (name kept from v1.x for compatibility). */
	api_key: string;
	deepl_api_key: string;
	azure_key: string;
	azure_region: string;
	baidu_app_id: string;
	baidu_secret: string;
	youdao_app_key: string;
	youdao_secret: string;
	alibaba_access_key_id: string;
	alibaba_access_key_secret: string;
	deepseek_api_key: string;
	deepseek_model: string;
	openai_base_url: string;
	openai_api_key: string;
	openai_model: string;
	source_language: string;
	target_language: string;
	auto_translate: boolean;
	merge_line_breaks: boolean;
	debounce_ms: number;
	cache_enabled: boolean;
	cache_persist: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
	provider: "google",
	api_key: "",
	deepl_api_key: "",
	azure_key: "",
	azure_region: "",
	baidu_app_id: "",
	baidu_secret: "",
	youdao_app_key: "",
	youdao_secret: "",
	alibaba_access_key_id: "",
	alibaba_access_key_secret: "",
	deepseek_api_key: "",
	deepseek_model: "deepseek-v4.1-flash",
	openai_base_url: "https://api.openai.com/v1",
	openai_api_key: "",
	openai_model: "",
	source_language: "auto",
	target_language: "zh-CN",
	auto_translate: true,
	merge_line_breaks: true,
	debounce_ms: 400,
	cache_enabled: true,
	cache_persist: false,
};

/** One row of the declarative settings page. */
interface Row {
	/** Unique among siblings; needed where names repeat (e.g. "Model"). */
	id?: string;
	name: string;
	desc?: string;
	visible?: () => boolean;
	render: (setting: Setting) => void;
}

interface Section {
	heading?: string;
	rows: Row[];
}

export class TranslateSettingTab extends PluginSettingTab {
	private statusEl: HTMLElement | null = null;

	constructor(app: App, private plugin: GoogleTranslatePlugin) {
		super(app, plugin);
	}

	/** Rendered by Obsidian and indexed for settings search. */
	getSettingDefinitions(): SettingDefinitionItem[] {
		return this.sections().map((section) => ({
			type: "group",
			id: section.heading ?? "service",
			heading: section.heading,
			items: section.rows.map((row) => ({
				id: row.id,
				name: row.name,
				desc: row.desc,
				visible: row.visible,
				render: (setting: Setting) => this.renderRow(setting, row),
			})),
		}));
	}

	private renderRow(setting: Setting, row: Row): void {
		setting.setName(row.name);
		if (row.desc) setting.setDesc(row.desc);
		row.render(setting);
	}

	/** Re-render after the provider changes, which swaps the credential rows. */
	private rebuild(): void {
		this.update();
	}

	private save = () => this.plugin.saveSettings();

	private sections(): Section[] {
		const s = this.plugin.settings;
		return [
			{ rows: this.providerRows() },
			{
				heading: "Languages",
				rows: [
					{
						name: "Source language",
						desc: "Language of the text you select. \"Detect language\" lets the translation service decide.",
						render: (setting) => setting.addDropdown((dropdown) => {
							for (const [code, name] of Object.entries(LANGUAGES)) dropdown.addOption(code, name);
							dropdown.setValue(s.source_language).onChange((value) => {
								s.source_language = value;
								void this.save();
							});
						}),
					},
					{
						name: "Target language",
						desc: "Language the translation is shown in.",
						render: (setting) => setting.addDropdown((dropdown) => {
							for (const [code, name] of Object.entries(LANGUAGES)) {
								if (code === "auto") continue;
								dropdown.addOption(code, name);
							}
							dropdown.setValue(s.target_language).onChange((value) => {
								s.target_language = value;
								this.plugin.refreshView();
								void this.save();
							});
						}),
					},
				],
			},
			{
				heading: "Behavior",
				rows: [
					{
						name: "Translate on selection",
						desc: "Automatically translate text as soon as you select it. Turn off to translate only via the command/hotkey.",
						render: (setting) => setting.addToggle((toggle) =>
							toggle.setValue(s.auto_translate).onChange((value) => {
								s.auto_translate = value;
								void this.save();
							})),
					},
					{
						name: "Merge hard line breaks",
						desc: "Join the line breaks that wrap paragraphs in PDFs/papers so a paragraph is translated as one block. Blank lines still separate paragraphs.",
						render: (setting) => setting.addToggle((toggle) =>
							toggle.setValue(s.merge_line_breaks).onChange((value) => {
								s.merge_line_breaks = value;
								this.plugin.retranslateLast();
								void this.save();
							})),
					},
					{
						name: "Selection delay (ms)",
						desc: "How long to wait after a selection settles before translating. Higher values save API quota while dragging.",
						render: (setting) => setting.addText((text) => {
							text.inputEl.type = "number";
							text.setValue(String(s.debounce_ms)).onChange((value) => {
								const parsed = Number(value);
								s.debounce_ms = Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_SETTINGS.debounce_ms;
								void this.save();
							});
						}),
					},
				],
			},
			{
				heading: "Cache",
				rows: [
					{
						name: "Cache translations",
						desc: "Remember past translations and reuse them when the same text and languages come up again, so no API quota is spent.",
						render: (setting) => setting.addToggle((toggle) =>
							toggle.setValue(s.cache_enabled).onChange((value) => {
								s.cache_enabled = value;
								void this.save();
							})),
					},
					{
						name: "Persist cache across restarts",
						desc: "Keep the cache in this vault's plugin data so it survives reloading Obsidian. Off by default; translated text is then stored on disk.",
						render: (setting) => setting.addToggle((toggle) =>
							toggle.setValue(s.cache_persist).onChange((value) => {
								s.cache_persist = value;
								void this.save();
							})),
					},
					{
						name: "Clear cache",
						desc: "Discard all remembered translations.",
						render: (setting) => {
							const updateDesc = () =>
								setting.setDesc(`Discard all remembered translations. Currently cached: ${this.plugin.cache.size}.`);
							updateDesc();
							setting.addButton((button) => button.setButtonText("Clear").onClick(() => {
								this.plugin.cache.clear();
								updateDesc();
								this.plugin.notify("Cache cleared");
								void this.save();
							}));
						},
					},
				],
			},
		];
	}

	/** Provider dropdown, every provider's credential fields (only the selected one's shown) and a test button. */
	private providerRows(): Row[] {
		const s = this.plugin.settings;
		const provider = getProvider(s.provider);
		const rows: Row[] = [
			{
				name: "Translation service",
				desc: provider.description,
				render: (setting) => setting.addDropdown((dropdown) => {
					for (const p of PROVIDERS) dropdown.addOption(p.id, p.name);
					dropdown.setValue(provider.id).onChange((value) => {
						void this.plugin.setProvider(value).then(() => this.rebuild());
					});
				}),
			},
		];

		// All providers' fields are listed so settings search can find them; only the active provider's are visible.
		for (const p of PROVIDERS) {
			for (const field of p.fields) {
				rows.push({
					id: field.key,
					name: field.name,
					desc: field.desc,
					visible: () => getProvider(this.plugin.settings.provider).id === p.id,
					render: (setting) => setting.addText((text) => {
						if (field.secret) text.inputEl.type = "password";
						text.setPlaceholder(field.placeholder ?? (field.optional ? "Optional" : ""))
							.setValue(s[field.key])
							.onChange((value) => {
								s[field.key] = value.trim();
								this.statusEl?.setText("");
								void this.save();
							});
					}),
				});
			}
		}

		rows.push({
			name: "Test connection",
			desc: `Check that ${provider.name} accepts these credentials.`,
			render: (setting) => {
				const statusEl = this.statusEl = setting.descEl.createDiv({ cls: "gst-test-status" });
				setting.addButton((button) => button.setButtonText("Test").onClick(() => {
					button.setDisabled(true).setButtonText("Testing…");
					statusEl.removeClass("gst-test-ok", "gst-test-error");
					statusEl.setText("");
					void this.plugin.translator.validate().then((result) => {
						button.setDisabled(false).setButtonText("Test");
						statusEl.setText(result.message);
						statusEl.addClass(result.ok ? "gst-test-ok" : "gst-test-error");
					});
				}));
			},
		});
		return rows;
	}
}
