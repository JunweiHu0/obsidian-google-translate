import { ItemView, setIcon, WorkspaceLeaf } from "obsidian";
import type GoogleTranslatePlugin from "./main";
import { LANGUAGES, languageName, VIEW_TYPE_TRANSLATION } from "./constants";

/**
 * Read-only side panel that displays the translation of the current selection.
 * The original text stays in the note on the left; this panel only ever shows
 * the result.
 */
export class TranslationView extends ItemView {
	private bodyEl!: HTMLElement;
	private sourceLabelEl!: HTMLElement;
	private targetSelectEl!: HTMLSelectElement;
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

		// --- Header: detected source, target dropdown, copy, lock ---
		const header = root.createDiv({ cls: "gst-header" });

		this.sourceLabelEl = header.createDiv({ cls: "gst-source-label", text: "" });

		const arrow = header.createSpan({ cls: "gst-arrow", text: "→" });
		arrow.toggle(false);

		this.targetSelectEl = header.createEl("select", { cls: "gst-target-select dropdown" });
		for (const [code, name] of Object.entries(LANGUAGES)) {
			if (code === "auto") continue;
			this.targetSelectEl.createEl("option", { value: code, text: name });
		}
		this.targetSelectEl.value = this.plugin.settings.target_language;
		this.targetSelectEl.addEventListener("change", async () => {
			this.plugin.settings.target_language = this.targetSelectEl.value;
			await this.plugin.saveSettings();
			this.plugin.retranslateLast();
		});

		const spacer = header.createDiv({ cls: "gst-spacer" });
		spacer.style.flex = "1";

		const copyBtn = header.createDiv({ cls: "clickable-icon gst-action" });
		setIcon(copyBtn, "copy");
		copyBtn.setAttribute("aria-label", "Copy translation");
		copyBtn.addEventListener("click", () => this.copyTranslation());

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

	/** Sync the target-language dropdown after a settings change. */
	refreshTargetLanguage(): void {
		if (this.targetSelectEl) this.targetSelectEl.value = this.plugin.settings.target_language;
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
