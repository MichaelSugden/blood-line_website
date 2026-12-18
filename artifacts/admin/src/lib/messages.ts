import type { FieldErrors } from "../components/form";
import { ApiFailure } from "./api";

// Field error codes from the API and the client checks, as short sentences.
const CODES: Record<string, string> = {
  missing: "Fill this in.",
  required: "Fill this in.",
  missing_translation: "This language is not added yet.",
  published_translation_removed: "A published language cannot be removed. Unpublish it first.",
  too_long: "This is too long.",
  too_short: "This is too short.",
  taken: "This is already used by another item in the same language.",
  duplicate: "This is already in use.",
  invalid_slug: "Use lowercase letters, numbers and single hyphens only.",
  invalid_key: "Use lowercase letters, numbers and single hyphens only.",
  invalid_anchor: "Use lowercase letters, numbers and single hyphens only.",
  invalid_country: "Use a two-letter country code, for example NL.",
  invalid_url: "Enter a full web address that starts with https://.",
  invalid_email: "Enter an email address, for example name@example.com.",
  invalid_href: "A link must be a web address, an email address or a page path that starts with /.",
  invalid_id: "Choose an item from the list.",
  not_found: "The chosen item no longer exists. Choose another.",
  duplicate_id: "An item is chosen twice.",
  admin_only: "Only an Admin can change this.",
  alt_missing: "The image has no alt text in this language. Add it in the media library, or mark the image as decorative.",
  exactly_one: "Choose exactly one label.",
  not_in_services: "The main service must be one of the chosen services.",
  fixed_after_publish: "The key cannot change after the label has been published.",
  not_allowed: "This cannot be set here.",
  invalid_characters: "Remove dashes used as punctuation, curly quotes and the | character.",
  live_page: "A live page has this address, so it cannot redirect.",
  loop: "The redirect would point back to itself.",
  invalid_path: "Enter a path that starts with /, without ? or #.",
  invalid_target: "Enter a path that starts with /, or a full https:// address.",
  must_be_empty_for_410: "Leave the target empty for 410 Gone.",
  target_is_gone: "The target is itself marked as gone.",
  chain_unresolved: "The target leads through too many redirects.",
  last_admin: "This would leave no active Admin.",
  same_as_email: "The password cannot be your email address.",
  too_common: "This password is too common. Choose another.",
  invalid_version: "Reload the item and try again.",
  set_differs: "The list changed. Reload and try again.",
};

// Codes whose sentence depends on the field.
const BY_FIELD: Record<string, string> = {
  "fromPath:duplicate": "This address already has a redirect.",
  "file:duplicate": "This file is already in the library.",
  "email:taken": "A user with this email address exists.",
  "role:last_admin": "This would leave no active Admin.",
  "status:active": "Disable the user first.",
};

export function fieldMessage(code: string): string {
  return CODES[code] ?? (code.startsWith("unknown:") ? "This field is not accepted." : "Check this value.");
}

export function mapFieldErrors(fields: Record<string, string> | undefined): FieldErrors {
  const out: FieldErrors = {};
  for (const [k, v] of Object.entries(fields ?? {})) out[k] = BY_FIELD[`${k.split(".").pop()}:${v}`] ?? fieldMessage(v);
  return out;
}

// One line for a failed request.
export function failureMessage(error: unknown): string {
  if (!(error instanceof ApiFailure)) return "Something went wrong. Try again.";
  switch (error.code) {
    case "network":
      return "The server could not be reached. Check your connection and try again.";
    case "unauthenticated":
      return "Your session has ended. Sign in again.";
    case "forbidden":
    case "forbidden_field":
      return "Your role does not allow this.";
    case "csrf_failed":
      return "The request was refused. Reload the page and try again.";
    case "version_conflict":
      return "Someone else changed this while you were editing. Load the latest version to continue.";
    case "slug_taken":
      return "The address is already used by another item.";
    case "still_referenced":
      return "Other items still use this, so it cannot be deleted.";
    case "too_large":
      return "The file is larger than 20 MB.";
    case "unsupported_media_type":
      return "Only JPEG, PNG, WebP, AVIF and SVG files are accepted.";
    case "publish_rules_failed":
      return "Some fields need attention before this can be published.";
    case "rate_limited":
      return "Too many attempts. Wait a few minutes and try again.";
    case "validation_failed":
      return "Some fields need attention.";
    case "not_found":
      return "This item no longer exists.";
    case "conflict":
      return "This cannot be done in the current state.";
    default:
      return "Something went wrong on the server. Try again.";
  }
}
