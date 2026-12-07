---
name: configure-google-translate
description: Configure the Multi-Engine Selection Translate Obsidian plugin — pick a translation service (Google, DeepL, Microsoft, Baidu, NetEase Youdao, Alibaba Cloud, DeepSeek or an OpenAI-compatible LLM), collect its credentials and language/behavior preferences, optionally validate the key, and write the plugin's data.json into the user's vault so setup needs no manual JSON editing.
---

# Configure Multi-Engine Selection Translate

Use this skill to set up the **Multi-Engine Selection Translate** Obsidian plugin for a user
by writing its `data.json` settings file directly into their vault. This replaces the
manual "open settings → paste key → pick languages" flow.

## What the plugin expects

Settings live at:

```
<vault>/.obsidian/plugins/google-selection-translate/data.json
```

`data.json` is a flat JSON object with exactly these keys (this is the `PluginSettings`
shape in `src/settings.ts`):

| Key | Type | Default | Meaning |
|---|---|---|---|
| `provider` | string | `"google"` | One of `google`, `deepl`, `microsoft`, `baidu`, `youdao`, `alibaba`, `deepseek`, `openai` |
| `api_key` | string | `""` | Google Cloud Translation API key (provider `google`) |
| `deepl_api_key` | string | `""` | DeepL auth key; Free keys end in `:fx` (provider `deepl`) |
| `azure_key` | string | `""` | Azure Translator resource key (provider `microsoft`) |
| `azure_region` | string | `""` | Azure resource region, e.g. `eastasia`; empty for global (provider `microsoft`) |
| `baidu_app_id` | string | `""` | Baidu Translate APP ID (provider `baidu`) |
| `baidu_secret` | string | `""` | Baidu Translate secret key (provider `baidu`) |
| `youdao_app_key` | string | `""` | Youdao 应用ID (provider `youdao`) |
| `youdao_secret` | string | `""` | Youdao 应用密钥 (provider `youdao`) |
| `alibaba_access_key_id` | string | `""` | Alibaba Cloud AccessKey ID (provider `alibaba`) |
| `alibaba_access_key_secret` | string | `""` | Alibaba Cloud AccessKey secret (provider `alibaba`) |
| `deepseek_api_key` | string | `""` | DeepSeek API key (provider `deepseek`) |
| `deepseek_model` | string | `"deepseek-v4.1-flash"` | DeepSeek model name (provider `deepseek`) |
| `openai_base_url` | string | `"https://api.openai.com/v1"` | OpenAI-compatible base URL (provider `openai`) |
| `openai_api_key` | string | `""` | Bearer token; may be empty for local servers (provider `openai`) |
| `openai_model` | string | `""` | Model name, e.g. `gpt-4o-mini`, `deepseek-chat` (provider `openai`) |
| `source_language` | string | `"auto"` | Language of selected text (`auto` = let Google detect) |
| `target_language` | string | `"zh-CN"` | Language translations are shown in (cannot be `auto`) |
| `auto_translate` | boolean | `true` | Translate automatically on selection |
| `merge_line_breaks` | boolean | `true` | Join PDF/paper hard-wrapped lines before translating |
| `debounce_ms` | number | `400` | Delay after a selection settles before translating |
| `cache_enabled` | boolean | `true` | Reuse past translations to save API quota |
| `cache_persist` | boolean | `false` | Keep the cache on disk across restarts |

Do **not** add or rename keys. An unknown key is ignored; a wrong type can break the toggle.
Do not write a `__cache` key — the plugin manages that itself.

## Steps

1. **Collect the settings from the user.** Ask for:
   - Which **translation service** (`provider`) to use, and that service's credentials (the keys
     marked with that provider in the table above). Only ask for the selected provider's keys.
     For Google: Google Cloud Console → enable *Cloud Translation API* → create an API key.
   - **Target language** (default `zh-CN`). Show the valid codes below.
   - **Source language** (default `auto`).
   - Optionally: `auto_translate`, `merge_line_breaks`, `debounce_ms`, `cache_enabled`,
     `cache_persist` — otherwise use the defaults above.

   Only ask about the optional keys if the user wants to tweak behavior; otherwise keep defaults.

2. **Validate the credentials (optional but recommended).** For Google, the `/languages` endpoint
   does not consume translation quota (for other providers, ask the user to click **Test** in the
   plugin's settings tab after reloading instead):

   ```bash
   curl -s -o /dev/null -w "%{http_code}" \
     "https://translation.googleapis.com/language/translate/v2/languages?key=<API_KEY>&target=en&model=nmt"
   ```

   `200` = the key works. `400/401/403` = bad or unauthorized key — tell the user and stop
   before writing.

3. **Locate the vault.** Ask for the vault's absolute path if you don't already know it.
   Resolve the target file:

   ```
   <vault>/.obsidian/plugins/google-selection-translate/data.json
   ```

   If the `google-selection-translate` folder does not exist, the plugin isn't installed yet —
   tell the user to install it first (from a GitHub release or the community store), or create
   the folder if they've placed `main.js`/`manifest.json`/`styles.css` there manually.

4. **Write `data.json`** with the collected values, e.g.:

   ```json
   {
     "api_key": "AIza...redacted...",
     "source_language": "auto",
     "target_language": "zh-CN",
     "auto_translate": true,
     "merge_line_breaks": true,
     "debounce_ms": 400,
     "cache_enabled": true,
     "cache_persist": false
   }
   ```

   If a `data.json` already exists, read it first and only overwrite the keys the user changed,
   preserving anything else.

5. **Tell the user to reload.** Obsidian reads `data.json` when the plugin loads, so ask them to
   toggle the plugin off/on in *Settings → Community plugins* (or reload the app) for the new
   settings to take effect. Suggest they open the plugin's settings tab and click **Test** to
   confirm the key.

## Valid language codes

Source language accepts `auto` plus any code below. Target language accepts any code below
**except** `auto`.

```
auto  Detect language        it    Italian
af    Afrikaans              ja    Japanese
ar    Arabic                 kn    Kannada
bg    Bulgarian              ko    Korean
bn    Bengali                lt    Lithuanian
ca    Catalan                lv    Latvian
cs    Czech                  ml    Malayalam
da    Danish                 mr    Marathi
de    German                 ms    Malay
el    Greek                  nl    Dutch
en    English                no    Norwegian
es    Spanish                pa    Punjabi
et    Estonian               pl    Polish
fa    Persian                pt    Portuguese
fi    Finnish                ro    Romanian
fr    French                 ru    Russian
gu    Gujarati               sk    Slovak
he    Hebrew                 sl    Slovenian
hi    Hindi                  sr    Serbian
hr    Croatian               sv    Swedish
hu    Hungarian              sw    Swahili
id    Indonesian             ta    Tamil
                             te    Telugu
                             th    Thai
                             tr    Turkish
                             uk    Ukrainian
                             ur    Urdu
                             vi    Vietnamese
                             zh-CN Chinese (Simplified)
                             zh-TW Chinese (Traditional)
```

## Security note

The API key is written in plaintext to the vault's `data.json` (same as configuring it through
the settings UI). Don't echo the full key back to the user or paste it into any external service.
