CREATE TABLE "store_branding" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "logo_svg" TEXT NOT NULL,
  CONSTRAINT "store_branding_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_branding_singleton" CHECK ("id" = 1)
);
