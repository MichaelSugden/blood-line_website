import { PUBLISH_RULES } from "@workspace/api-zod";
import type { ItemType, RequiredFields } from "./judge";

// The admin publish rules (camelCase API names) as database column names, per launch item type.
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
export const REQUIRED_FIELDS = Object.fromEntries(
  Object.entries(PUBLISH_RULES).map(([type, r]) => [type.replace(/-/g, "_"), { parent: r.parent.map(snake), tr: r.tr.map(snake), rich: r.rich.map(snake), lists: r.lists.map(snake) }]),
) as Partial<Record<ItemType, RequiredFields>>;
