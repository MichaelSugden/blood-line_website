import type { ApiErrorCode, ContentTypeName } from "@workspace/api-zod";
import { ApiFailure } from "../lib/api";
import { failureMessage, mapFieldErrors } from "../lib/messages";
import { countOf, errorLabel } from "./content-config";

export type BulkVerb = "publish" | "unpublish" | "archive" | "delete" | "homeOn" | "homeOff" | "date";

const DONE: Record<BulkVerb, [done: string, not: string]> = {
  publish: ["published", "not published"],
  unpublish: ["moved to draft", "not moved to draft"],
  archive: ["archived", "not archived"],
  delete: ["deleted", "not deleted"],
  homeOn: ["set to show on the home page", "not changed"],
  homeOff: ["set to not show on the home page", "not changed"],
  date: ["saved with the date", "not changed"],
};

// "12 published. 3 not published:"
export function bulkSummary(type: ContentTypeName, verb: BulkVerb, ok: number, failed: number): string {
  const [done, not] = DONE[verb];
  const parts = ok || !failed ? [`${countOf(type, ok)} ${done}.`] : [];
  if (failed) parts.push(`${ok ? failed : countOf(type, failed)} ${not}:`);
  return parts.join(" ");
}

// Why one item was refused, in the words of the edit screen: the message, then each field with its problem.
export function bulkReason(type: ContentTypeName, error: { code: ApiErrorCode; fields?: Record<string, string> }): string {
  const fields = Object.entries(mapFieldErrors(error.fields)).map(([k, v]) => `${errorLabel(type, k)}: ${v}`);
  return [failureMessage(new ApiFailure(0, error.code, "")), ...fields].join(" ");
}
