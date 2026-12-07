import { App, PluginSettingTab, Setting } from "obsidian";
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

export class TranslateSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: GoogleTranslatePlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		this.displayProvider(containerEl);

		new Setting(containerEl).setName("Languages").setHeading();

		new Setting(containerEl)
			.setName("Source language")
			.setDesc("Language of the text you select. \"Detect language\" lets the translation service decide.")
			.addDropdown((dropdown) => {
				for (const [code, name] of Object.entries(LANGUAGES))
					dropdown.addOption(code, name);
				dropdown.setValue(this.plugin.settings.source_language)
					.onChange(async (value) => {
						this.plugin.settings.source_language = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("Target language")
			.setDesc("Language the translation is shown in.")
			.addDropdown((dropdown) => {
				for (const [code, name] of Object.entries(LANGUAGES)) {
					if (code === "auto") continue;
					dropdown.addOption(code, name);
				}
				dropdown.setValue(this.plugin.settings.target_language)
					.onChange(async (value) => {
						this.plugin.settings.target_language = value;
						this.plugin.refreshView();
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl).setName("Behavior").setHeading();

		new Setting(containerEl)
			.setName("Translate on selection")
			.setDesc("Automatically translate text as soon as you select it. Turn off to translate only via the command/hotkey.")
			.addToggle((toggle) => {
				toggle.setValue(this.plugin.settings.auto_translate)
					.onChange(async (value) => {
						this.plugin.settings.auto_translate = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("Merge hard line breaks")
			.setDesc("Join the line breaks that wrap paragraphs in PDFs/papers so a paragraph is translated as one block. Blank lines still separate paragraphs.")
			.addToggle((toggle) => {
				toggle.setValue(this.plugin.settings.merge_line_breaks)
					.onChange(async (value) => {
						this.plugin.settings.merge_line_breaks = value;
						this.plugin.retranslateLast();
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("Selection delay (ms)")
			.setDesc("How long to wait after a selection settles before translating. Higher values save API quota while dragging.")
			.addText((text) => {
				text.inputEl.type = "number";
				text.setValue(String(this.plugin.settings.debounce_ms))
					.onChange(async (value) => {
						const parsed = Number(value);
						this.plugin.settings.debounce_ms = Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_SETTINGS.debounce_ms;
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl).setName("Cache").setHeading();

		new Setting(containerEl)
			.setName("Cache translations")
			.setDesc("Remember past translations and reuse them when the same text and languages come up again, so no API quota is spent.")
			.addToggle((toggle) => {
				toggle.setValue(this.plugin.settings.cache_enabled)
					.onChange(async (value) => {
						this.plugin.settings.cache_enabled = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("Persist cache across restarts")
			.setDesc("Keep the cache in this vault's plugin data so it survives reloading Obsidian. Off by default; translated text is then stored on disk.")
			.addToggle((toggle) => {
				toggle.setValue(this.plugin.settings.cache_persist)
					.onChange(async (value) => {
						this.plugin.settings.cache_persist = value;
						await this.plugin.saveSettings();
					});
			});

		const cacheSetting = new Setting(containerEl).setName("Clear cache");
		const updateCacheDesc = () =>
			cacheSetting.setDesc(`Discard all remembered translations. Currently cached: ${this.plugin.cache.size}.`);
		updateCacheDesc();
		cacheSetting.addButton((button) => {
			button.setButtonText("Clear").onClick(async () => {
				this.plugin.cache.clear();
				await this.plugin.saveSettings();
				updateCacheDesc();
				this.plugin.notify("Cache cleared");
			});
		});
	}

	/** Provider dropdown plus the credential fields of the selected provider. */
	private displayProvider(containerEl: HTMLElement): void {
		const provider = getProvider(this.plugin.settings.provider);

		new Setting(containerEl)
			.setName("Translation service")
			.setDesc(provider.description)
			.addDropdown((dropdown) => {
				for (const p of PROVIDERS) dropdown.addOption(p.id, p.name);
				dropdown.setValue(provider.id).onChange(async (value) => {
					await this.plugin.setProvider(value);
					this.display();
				});
			});

		for (const field of provider.fields) {
			new Setting(containerEl).setName(field.name).setDesc(field.desc).addText((text) => {
				if (field.secret) text.inputEl.type = "password";
				text.setPlaceholder(field.placeholder ?? (field.optional ? "Optional" : ""))
					.setValue(this.plugin.settings[field.key])
					.onChange(async (value) => {
						this.plugin.settings[field.key] = value.trim();
						statusEl.setText("");
						await this.plugin.saveSettings();
					});
			});
		}

		const testSetting = new Setting(containerEl)
			.setName("Test connection")
			.setDesc(`Check that ${provider.name} accepts these credentials.`);
		const statusEl = testSetting.descEl.createDiv({ cls: "gst-test-status" });
		testSetting.addButton((button) => {
			button.setButtonText("Test").onClick(async () => {
				button.setDisabled(true).setButtonText("Testing…");
				statusEl.removeClass("gst-test-ok", "gst-test-error");
				statusEl.setText("");
				const result = await this.plugin.translator.validate();
				button.setDisabled(false).setButtonText("Test");
				statusEl.setText(result.message);
				statusEl.addClass(result.ok ? "gst-test-ok" : "gst-test-error");
			});
		});
	}
}
