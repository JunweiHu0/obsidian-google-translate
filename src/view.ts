import { ItemView, setIcon, WorkspaceLeaf } from "obsidian";
import type GoogleTranslatePlugin from "./main";
import { LANGUAGES, languageName, VIEW_TYPE_TRANSLATION } from "./constants";
import { PROVIDERS } from "./providers";

/**
 * Read-only side panel that displays the translation of the current selection.
 * The original text stays in the note on the left; this panel only ever shows
 * the result.
 */
export class TranslationView extends ItemView {
	private bodyEl!: HTMLElement;
	private sourceLabelEl!: HTMLElement;
	private targetSelectEl!: HTMLSelectElement;
	private providerSelectEl!: HTMLSelectElement;
	private lockBtn!: HTMLElement;

	/** When locked, incoming selections are ignored so the user can read/copy. */
	locked = false;

	constructor(leaf: WorkspaceLeaf, private plugin: GoogleTranslatePlugin) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_TRANSLATION;
	}

	getDisplayText(): string {
		return "Translation";
	}

	getIcon(): string {
		return "languages";
	}

	async onOpen(): Promise<void> {
		const root = this.contentEl;
		root.empty();
		root.addClass("gst-view");

		// --- Header: provider, detected source, target dropdown, copy, lock ---
		const header = root.createDiv({ cls: "gst-header" });

		this.providerSelectEl = header.createEl("select", { cls: "gst-provider-select dropdown" });
		this.providerSelectEl.setAttribute("aria-label", "Translation service");
		for (const p of PROVIDERS) this.providerSelectEl.createEl("option", { value: p.id, text: p.name });
		this.providerSelectEl.value = this.plugin.settings.provider;
		this.providerSelectEl.addEventListener("change", () => {
			void this.plugin.setProvider(this.providerSelectEl.value);
		});
		header.createDiv({ cls: "gst-break" });

		this.sourceLabelEl = header.createDiv({ cls: "gst-source-label", text: "" });

		const arrow = header.createSpan({ cls: "gst-arrow", text: "→" });
		arrow.toggle(false);

		this.targetSelectEl = header.createEl("select", { cls: "gst-target-select dropdown" });
		for (const [code, name] of Object.entries(LANGUAGES)) {
			if (code === "auto") continue;
			this.targetSelectEl.createEl("option", { value: code, text: name });
		}
		this.targetSelectEl.value = this.plugin.settings.target_language;
		this.targetSelectEl.addEventListener("change", () => {
			this.plugin.settings.target_language = this.targetSelectEl.value;
			void this.plugin.saveSettings().then(() => this.plugin.retranslateLast());
		});

		header.createDiv({ cls: "gst-spacer" });

		const copyBtn = header.createDiv({ cls: "clickable-icon gst-action" });
		setIcon(copyBtn, "copy");
		copyBtn.setAttribute("aria-label", "Copy translation");
		copyBtn.addEventListener("click", () => void this.copyTranslation());

		this.lockBtn = header.createDiv({ cls: "clickable-icon gst-action" });
		this.updateLockIcon();
		this.lockBtn.addEventListener("click", () => {
			this.locked = !this.locked;
			this.updateLockIcon();
		});

		// --- Body: the translation itself ---
		this.bodyEl = root.createDiv({ cls: "gst-body" });
		this.showEmpty();
	}

	private updateLockIcon(): void {
		setIcon(this.lockBtn, this.locked ? "lock" : "unlock");
		this.lockBtn.setAttribute(
			"aria-label",
			this.locked ? "Locked — selections are ignored" : "Lock panel to current translation",
		);
		this.lockBtn.toggleClass("gst-locked", this.locked);
	}

	/** Sync the header dropdowns after a settings change. */
	refreshControls(): void {
		if (this.targetSelectEl) this.targetSelectEl.value = this.plugin.settings.target_language;
		if (this.providerSelectEl) this.providerSelectEl.value = this.plugin.settings.provider;
	}

	showEmpty(): void {
		this.sourceLabelEl.setText("");
		this.bodyEl.empty();
		this.bodyEl.createDiv({ cls: "gst-placeholder", text: "Select text in a note to translate it." });
	}

	showLoading(): void {
		this.bodyEl.empty();
		this.bodyEl.createDiv({ cls: "gst-placeholder", text: "Translating…" });
	}

	showError(message: string): void {
		this.sourceLabelEl.setText("");
		this.bodyEl.empty();
		this.bodyEl.createDiv({ cls: "gst-error", text: message });
	}

	showTranslation(translation: string, detectedSource?: string): void {
		this.sourceLabelEl.setText(
			detectedSource ? languageName(detectedSource) : languageName(this.plugin.settings.source_language),
		);
		this.bodyEl.empty();
		// Preserve line breaks from the original selection.
		this.bodyEl.createDiv({ cls: "gst-translation", text: translation });
	}

	private async copyTranslation(): Promise<void> {
		const text = this.bodyEl.querySelector(".gst-translation")?.textContent;
		if (text) {
			await navigator.clipboard.writeText(text);
			this.plugin.notify("Translation copied");
		}
	}
}
