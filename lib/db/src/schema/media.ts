import { sql } from "drizzle-orm";
import { boolean, check, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, createdBy, locale } from "./common";

export const mediaKind = pgEnum("media_kind", ["image", "svg"]);

export type MediaVariant = {
  width: number;
  format: "avif" | "webp" | "jpeg" | "png";
  key: string;
  bytes: number;
};

// 4.5
export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: mediaKind("kind").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sha256: text("sha256").notNull().unique(),
    width: integer("width"),
    height: integer("height"),
    bytes: integer("bytes").notNull(),
    storageKey: text("storage_key").notNull(),
    variants: jsonb("variants").$type<MediaVariant[]>().notNull().default([]),
    focalX: real("focal_x"),
    focalY: real("focal_y"),
    isDecorative: boolean("is_decorative").notNull().default(false),
    // Optimistic lock for alt text and focus edits in the admin (api-design.md 5.2).
    version: integer("version").notNull().default(1),
    legacyWpId: integer("legacy_wp_id").unique(),
    legacyUrl: text("legacy_url"),
    createdBy: createdBy(),
    createdAt: createdAt(),
  },
  (t) => [
    check("media_focal_x_range", sql`${t.focalX} is null or (${t.focalX} >= 0 and ${t.focalX} <= 1)`),
    check("media_focal_y_range", sql`${t.focalY} is null or (${t.focalY} >= 0 and ${t.focalY} <= 1)`),
  ],
);

export const mediaTranslations = pgTable(
  "media_translations",
  {
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    alt: text("alt").notNull(),
    caption: text("caption"),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.locale] })],
);

// Media foreign keys elsewhere are restrict: a file in use cannot be deleted.
export const mediaRef = (name: string) => uuid(name).references(() => media.id, { onDelete: "restrict" });
