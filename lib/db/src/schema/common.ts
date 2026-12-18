import { integer, pgEnum, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth";

export const contentStatus = pgEnum("content_status", ["draft", "published", "archived"]);
export const locale = pgEnum("locale", ["en", "nl"]);

export const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const createdBy = () => uuid("created_by").references(() => users.id, { onDelete: "set null" });
export const updatedBy = () => uuid("updated_by").references(() => users.id, { onDelete: "set null" });

// Columns every content parent row carries (data-model.md section 1).
export const contentColumns = () => ({
  status: contentStatus("status").notNull().default("draft"),
  version: integer("version").notNull().default(1),
  createdBy: createdBy(),
  updatedBy: updatedBy(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
