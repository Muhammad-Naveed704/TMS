/**
 * Tiny translation layer. English text is the key; Urdu comes from the dictionaries in ./ur.
 * Missing Urdu falls back to the English text, so screens never break while translation is in progress.
 *
 *   t("New booking")                       → "نئی بکنگ"
 *   t("{count} orders found", { count: 5 }) → "5 آرڈر ملے"
 */
import { common } from "./ur/common";
import { layout } from "./ur/layout";
import { ops } from "./ur/ops";
import { records } from "./ur/records";
import { admin } from "./ur/admin";
import { print } from "./ur/print";
import { reports } from "./ur/reports";
import { money } from "./ur/money";
import { login } from "./ur/login";

export type Locale = "en" | "ur";
export type Vars = Record<string, string | number | null | undefined>;
export const LOCALES: Locale[] = ["en", "ur"];
export const LOCALE_STORAGE_KEY = "fp_lang";

// Each screen group keeps its own dictionary file so several people can translate at once.
const urdu: Record<string, string> = { ...common, ...layout, ...ops, ...records, ...admin, ...print, ...reports, ...money, ...login };

function fill(text: string, vars?: Vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (vars[key] === undefined || vars[key] === null ? match : String(vars[key])));
}

/** Translate English UI text into the given language. */
export function translate(locale: Locale, text: string, vars?: Vars): string {
  if (locale === "en" || !text) return fill(text, vars);
  return fill(urdu[text] ?? urdu[text.trim()] ?? text, vars);
}

/** Has this text got an Urdu translation? (Used by the dev check script.) */
export const hasUrdu = (text: string) => text in urdu;

// The current language for code that runs outside React (toasts helpers, confirm dialogs, print helpers).
let current: Locale = "en";
export const setCurrentLocale = (locale: Locale) => { current = locale; };
export const currentLocale = () => current;
/** Translate using the language the user picked, for non-component code. */
export const tr = (text: string, vars?: Vars) => translate(current, text, vars);

/** Always-English text, for screens kept in English (Settings). Still fills {placeholders}. */
export const english = (text: string, vars?: Vars) => translate("en", text, vars);
