import { toast } from "sonner";

/** Client-side checks that mirror the server rules, so mistakes show before a request is sent. */
export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

export const PASSWORD_RULES: { label: string; test: (v: string) => boolean }[] = [
  { label: "At least 10 characters", test: (v) => v.length >= 10 },
  { label: "One uppercase letter (A–Z)", test: (v) => /[A-Z]/.test(v) },
  { label: "One lowercase letter (a–z)", test: (v) => /[a-z]/.test(v) },
  { label: "One number (0–9)", test: (v) => /[0-9]/.test(v) },
];
export const passwordProblems = (value: string) => PASSWORD_RULES.filter((rule) => !rule.test(value)).map((rule) => rule.label);

export const RESERVED_SUBDOMAINS = ["www", "admin", "api", "app", "platform", "mail", "support", "help", "static", "assets", "login", "status", "blog", "docs"];
export function subdomainProblem(slug: string) {
  if (!slug) return "Subdomain is required";
  if (!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return "Use 3–40 lowercase letters, numbers or hyphens; start with a letter and don't end with a hyphen";
  if (RESERVED_SUBDOMAINS.includes(slug)) return `“${slug}” is reserved — choose another`;
  return null;
}

export type FieldErrors = Record<string, string | undefined>;
export const hasErrors = (errors: FieldErrors) => Object.values(errors).some(Boolean);

/** Toast listing every field problem (shown when a form is submitted with mistakes). */
export function toastFieldErrors(errors: FieldErrors) {
  const list = Object.values(errors).filter(Boolean) as string[];
  toast.error("Please fix the highlighted fields", { description: list.join(" · ") });
}

/** Toast for a failed request; the API client already makes the message readable. */
export function toastError(error: unknown, title: string) {
  toast.error(title, { description: error instanceof Error ? error.message : "Something went wrong. Please try again." });
}
