-- Demo shops live for two days, and their recorded answers belong to the old tools. Visitors get a new one.
DELETE FROM "workspaces" WHERE "is_demo";--> statement-breakpoint
ALTER TABLE "conversations" ALTER COLUMN "value" SET DATA TYPE numeric(14, 2);--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "total" SET DATA TYPE numeric(14, 2);--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "price" SET DATA TYPE numeric(14, 2);--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "stock" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "details" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "is_archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "profile" jsonb;--> statement-breakpoint
-- A real shop keeps what was fixed in the code until now.
UPDATE "workspaces" SET "profile" = '{"name":"Tidewater Bikes","about":"","currency":"AUD","timeZone":"Australia/Perth","deliveryFee":90,"visitName":"test ride","bookingDays":[2,3,4,5,6],"bookingTimes":["10:00","11:30","14:00","15:30"]}';--> statement-breakpoint
ALTER TABLE "workspaces" ALTER COLUMN "profile" SET NOT NULL;--> statement-breakpoint
UPDATE "products" SET "details" = jsonb_build_array(
  jsonb_build_object('label', 'Good for', 'value', (SELECT coalesce(string_agg(use, ', '), '-') FROM jsonb_array_elements_text("uses") use)),
  jsonb_build_object('label', 'Range', 'value', "range_km" || ' km'),
  jsonb_build_object('label', 'Weight', 'value', "weight_kg" || ' kg'),
  jsonb_build_object('label', 'Rider', 'value', "height_min_cm" || ' to ' || "height_max_cm" || ' cm'));--> statement-breakpoint
UPDATE "bookings" SET "kind" = 'visit' WHERE "kind" = 'test_ride';--> statement-breakpoint
UPDATE "conversations" SET "facts" = jsonb_strip_nulls(("facts" - 'use' - 'riderHeightCm') || jsonb_build_object('need', "facts"->'use', 'details', ("facts"->>'riderHeightCm') || ' cm tall'));--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "range_km";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "weight_kg";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "height_min_cm";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "height_max_cm";--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "uses";
