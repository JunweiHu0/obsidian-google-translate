import { App, PluginSettingTab, Setting } from "obsidian";
import type GoogleTranslatePlugin from "./main";
import { LANGUAGES } from "./constants";

export interface PluginSettings {
	api_key: string;
	source_language: string;
	target_language: string;
	auto_translate: boolean;
	merge_line_breaks: boolean;
	debounce_ms: number;
	cache_enabled: boolean;
	cache_persist: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
	api_key: "",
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

		const apiKeySetting = new Setting(containerEl)
			.setName("Google API key")
			.setDesc("Google Cloud Translation API key. Stored in this vault's plugin data.");

		const statusEl = apiKeySetting.descEl.createDiv({ cls: "gst-test-status" });

		apiKeySetting.addText((text) => {
			text.inputEl.type = "password";
			text.setPlaceholder("Enter API key")
				.setValue(this.plugin.settings.api_key)
				.onChange(async (value) => {
					this.plugin.settings.api_key = value.trim();
					this.plugin.translator.setApiKey(this.plugin.settings.api_key);
					statusEl.setText("");
					await this.plugin.saveSettings();
				});
		});

		apiKeySetting.addButton((button) => {
			button.setButtonText("Test").onClick(async () => {
				button.setDisabled(true).setButtonText("Testing…");
				statusEl.removeClass("gst-test-ok", "gst-test-error");
				const result = await this.plugin.translator.validate(this.plugin.settings.api_key);
				button.setDisabled(false).setButtonText("Test");
				statusEl.setText(result.message);
				statusEl.addClass(result.ok ? "gst-test-ok" : "gst-test-error");
			});
		});

		new Setting(containerEl)
			.setName("Source language")
			.setDesc("Language of the text you select. \"Detect language\" lets Google decide.")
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
						this.plugin.refreshViewLanguages();
						await this.plugin.saveSettings();
					});
			});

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
}
