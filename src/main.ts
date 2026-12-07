import { Notice, Plugin, WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS, type PluginSettings, TranslateSettingTab } from "./settings";
import { Translator, normalizeText } from "./translator";
import { isProviderId } from "./providers";
import { TranslationCache, type CacheEntry } from "./cache";
import { TranslationView } from "./view";
import { VIEW_TYPE_TRANSLATION } from "./constants";

export default class GoogleTranslatePlugin extends Plugin {
	settings!: PluginSettings;
	translator = new Translator(() => this.settings);
	cache = new TranslationCache();

	/** Last text we translated, used for de-duplication and re-translation. */
	private lastText = "";
	private debounceTimer: number | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.registerView(VIEW_TYPE_TRANSLATION, (leaf) => new TranslationView(leaf, this));

		this.addRibbonIcon("languages", "Open translation panel", () => this.activateView());

		this.addCommand({
			id: "open-translation-panel",
			name: "Open translation panel",
			callback: () => this.activateView(),
		});

		this.addCommand({
			id: "translate-selection",
			name: "Translate current selection",
			callback: () => this.handleSelection(this.readSelection(), true),
		});

		this.addSettingTab(new TranslateSettingTab(this.app, this));

		// Core mechanism: any selection change anywhere triggers a debounced translate.
		// selectionchange covers edit, live-preview and reading modes alike.
		this.registerDomEvent(activeDocument, "selectionchange", () => {
			if (!this.settings.auto_translate) return;
			this.scheduleSelectionTranslate();
		});
	}

	onunload(): void {
		if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
	}

	private scheduleSelectionTranslate(): void {
		if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
		this.debounceTimer = window.setTimeout(() => {
			this.debounceTimer = null;
			void this.handleSelection(this.readSelection(), false);
		}, this.settings.debounce_ms);
	}

	/** Read the current selection, ignoring selections made inside our own panel. */
	private readSelection(): string {
		const selection = window.getSelection();
		if (!selection || selection.isCollapsed) return "";
		if (selection.anchorNode) {
			const el = selection.anchorNode.instanceOf(Element)
				? selection.anchorNode
				: selection.anchorNode.parentElement;
			if (el?.closest(".gst-view")) return "";
		}
		return selection.toString().trim();
	}

	/**
	 * Translate `text` and push the result to the panel.
	 * @param force - when true (manual command), bypass the de-dup and lock checks.
	 */
	private async handleSelection(text: string, force: boolean): Promise<void> {
		const view = this.getView();
		if (!text) return;

		if (!force) {
			if (view?.locked) return;
			if (text === this.lastText) return;
		}
		this.lastText = text;

		// Make sure the panel is visible before showing progress.
		const activeView = view ?? await this.openView();
		if (!activeView) return;

		const provider = this.settings.provider;
		const from = this.settings.source_language;
		const to = this.settings.target_language;
		const toTranslate = this.settings.merge_line_breaks ? normalizeText(text) : text;

		// Serve from cache when we've translated this exact text/language pair before.
		if (this.settings.cache_enabled) {
			const cached = this.cache.get(provider, from, to, toTranslate);
			if (cached) {
				activeView.showTranslation(cached.translation, cached.detected_language);
				return;
			}
		}

		activeView.showLoading();
		const result = await this.translator.translate(toTranslate, from, to);

		// A newer selection (or a provider switch) may have superseded this one while awaiting the request.
		if (!force && text !== this.lastText) return;
		if (provider !== this.settings.provider) return;

		if (result.status_code === 200 && result.translation !== undefined) {
			if (this.settings.cache_enabled) {
				this.cache.set(provider, from, to, toTranslate, {
					translation: result.translation,
					detected_language: result.detected_language,
				});
				if (this.settings.cache_persist) await this.saveSettings();
			}
			activeView.showTranslation(result.translation, result.detected_language);
		} else {
			activeView.showError(result.message ?? "Translation failed");
		}
	}

	/** Re-run the last translation, e.g. after the target language changed. */
	retranslateLast(): void {
		if (this.lastText) {
			const text = this.lastText;
			this.lastText = ""; // bypass the de-dup guard
			void this.handleSelection(text, true);
		}
	}

	/** Sync the panel's dropdowns after a settings change. */
	refreshView(): void {
		this.getView()?.refreshControls();
	}

	/** Switch translation service, persist it, and re-translate the last selection. */
	async setProvider(id: string): Promise<void> {
		if (!isProviderId(id) || id === this.settings.provider) return;
		this.settings.provider = id;
		await this.saveSettings();
		this.refreshView();
		this.retranslateLast();
	}

	notify(message: string): void {
		new Notice(message, 2000);
	}

	// --- View management ---

	private getView(): TranslationView | null {
		const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_TRANSLATION).first();
		return (leaf?.view as TranslationView) ?? null;
	}

	private async openView(): Promise<TranslationView | null> {
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_TRANSLATION).first();
		const leaf: WorkspaceLeaf | null = existing ?? this.app.workspace.getRightLeaf(false);
		if (!leaf) return null;
		if (!existing) await leaf.setViewState({ type: VIEW_TYPE_TRANSLATION, active: true });
		return leaf.view as TranslationView;
	}

	async activateView(): Promise<void> {
		const view = await this.openView();
		if (view) await this.app.workspace.revealLeaf(view.leaf);
	}

	// --- Settings persistence ---

	async loadSettings(): Promise<void> {
		const data = ((await this.loadData()) ?? {}) as Partial<PluginSettings> & { __cache?: CacheEntry[] };
		const { __cache, ...settingsData } = data;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, settingsData);
		if (!isProviderId(this.settings.provider)) this.settings.provider = DEFAULT_SETTINGS.provider;
		if (this.settings.cache_persist && Array.isArray(__cache))
			this.cache.load(__cache);
	}

	async saveSettings(): Promise<void> {
		await this.saveData({
			...this.settings,
			__cache: this.settings.cache_persist ? this.cache.serialize() : undefined,
		});
	}
}
