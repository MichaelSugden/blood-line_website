ALTER TABLE "posts" ALTER COLUMN "cover_media_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "location_labels" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;