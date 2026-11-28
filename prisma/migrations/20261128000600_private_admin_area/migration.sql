ALTER TABLE "admin_sessions" ADD COLUMN "unlocked_until" TIMESTAMPTZ(3),
  ADD COLUMN "unlock_version" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "staff_accounts" (
  "id" SERIAL PRIMARY KEY, "email" TEXT NOT NULL UNIQUE, "display_name" VARCHAR(80) NOT NULL,
  "password_hash" TEXT NOT NULL, "disabled_at" TIMESTAMPTZ(3)
);
CREATE TABLE "staff_sessions" (
  "token_hash" TEXT PRIMARY KEY, "staff_id" INTEGER NOT NULL REFERENCES "staff_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "expires_at" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "staff_sessions_staff_id_idx" ON "staff_sessions" ("staff_id");
CREATE TABLE "staff_drafts" (
  "staff_id" INTEGER NOT NULL REFERENCES "staff_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL, "data" JSONB NOT NULL, "revision" INTEGER NOT NULL DEFAULT 1, "updated_at" TIMESTAMPTZ(3) NOT NULL,
  PRIMARY KEY ("staff_id", "kind")
);
ALTER TABLE "invoices" ADD COLUMN "staff_id" INTEGER REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD COLUMN "staff_id" INTEGER REFERENCES "staff_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
