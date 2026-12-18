import type { Locale } from "@workspace/i18n";

// Locales each content type must publish together (data-model.md section 3). Posts publish per language and may launch
// in one language only (strategy Q18, decided 2026-12-15), so no locale is required for them.
export const REQUIRED_LOCALES = {
  labels: ["en", "nl"],
  locations: ["en", "nl"],
  services: ["en", "nl"],
  team_members: ["en", "nl"],
  case_studies: ["en", "nl"],
  fixed_pages: ["en", "nl"],
  posts: [],
} as const satisfies Record<string, readonly Locale[]>;

export type ContentType = keyof typeof REQUIRED_LOCALES;
