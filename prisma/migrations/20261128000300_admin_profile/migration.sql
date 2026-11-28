ALTER TABLE "admin_accounts"
  ADD COLUMN "display_name" VARCHAR(80),
  ADD COLUMN "profile_phone" VARCHAR(30),
  ADD COLUMN "profile_photo" BYTEA,
  ADD CONSTRAINT "admin_profile_photo_size" CHECK (octet_length("profile_photo") <= 49152);
