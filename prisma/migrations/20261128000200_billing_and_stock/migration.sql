-- CreateEnum
CREATE TYPE "StockDirection" AS ENUM ('IN', 'OUT');

-- CreateTable
CREATE TABLE "purchases" (
    "id" SERIAL NOT NULL,
    "request_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "supplier_id" INTEGER NOT NULL,
    "supplier_name" TEXT NOT NULL,
    "transport" DECIMAL(20,2) NOT NULL,
    "hamali" DECIMAL(20,2) NOT NULL,
    "total" DECIMAL(20,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_lines" (
    "id" SERIAL NOT NULL,
    "purchase_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "product_name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "entered_rate" DECIMAL(16,2) NOT NULL,
    "offer_percent" DECIMAL(5,2) NOT NULL,
    "net_rate" DECIMAL(16,2) NOT NULL,
    "gst_percent" DECIMAL(5,2) NOT NULL,
    "base" DECIMAL(20,2) NOT NULL,
    "gst" DECIMAL(20,2) NOT NULL,
    "transport" DECIMAL(20,2) NOT NULL,
    "hamali" DECIMAL(20,2) NOT NULL,
    "total" DECIMAL(20,2) NOT NULL,
    "landed_rate" DECIMAL(24,4) NOT NULL,

    CONSTRAINT "purchase_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" SERIAL NOT NULL,
    "request_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "customer_address" TEXT NOT NULL,
    "includes_tax" BOOLEAN NOT NULL,
    "taxable" DECIMAL(20,2) NOT NULL,
    "cgst" DECIMAL(20,2) NOT NULL,
    "sgst" DECIMAL(20,2) NOT NULL,
    "total" DECIMAL(20,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_lines" (
    "id" SERIAL NOT NULL,
    "invoice_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "product_name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "sale_rate" DECIMAL(16,2) NOT NULL,
    "reference_rate" DECIMAL(16,2) NOT NULL,
    "gst_percent" DECIMAL(5,2) NOT NULL,
    "taxable" DECIMAL(20,2) NOT NULL,
    "cgst" DECIMAL(20,2) NOT NULL,
    "sgst" DECIMAL(20,2) NOT NULL,
    "total" DECIMAL(20,2) NOT NULL,

    CONSTRAINT "invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "purchase_line_id" INTEGER,
    "invoice_line_id" INTEGER,
    "direction" "StockDirection" NOT NULL,
    "date" DATE NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" SERIAL NOT NULL,
    "request_id" TEXT,
    "invoice_id" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "mode" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" SERIAL NOT NULL,
    "request_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchases_request_id_key" ON "purchases"("request_id");

-- CreateIndex
CREATE INDEX "purchase_lines_purchase_id_id_idx" ON "purchase_lines"("purchase_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_request_id_key" ON "invoices"("request_id");

-- CreateIndex
CREATE INDEX "invoices_date_idx" ON "invoices"("date");

-- CreateIndex
CREATE INDEX "invoice_lines_invoice_id_id_idx" ON "invoice_lines"("invoice_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_purchase_line_id_key" ON "stock_movements"("purchase_line_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_invoice_line_id_key" ON "stock_movements"("invoice_line_id");

-- CreateIndex
CREATE INDEX "stock_movements_product_id_direction_idx" ON "stock_movements"("product_id", "direction");

-- CreateIndex
CREATE UNIQUE INDEX "payments_request_id_key" ON "payments"("request_id");

-- CreateIndex
CREATE INDEX "payments_invoice_id_idx" ON "payments"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_request_id_key" ON "expenses"("request_id");

-- CreateIndex
CREATE INDEX "expenses_date_idx" ON "expenses"("date");

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_purchase_line_id_fkey" FOREIGN KEY ("purchase_line_id") REFERENCES "purchase_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_invoice_line_id_fkey" FOREIGN KEY ("invoice_line_id") REFERENCES "invoice_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "stock_movements" ADD CONSTRAINT "valid_movement_source" CHECK ("quantity" > 0 AND (("direction" = 'IN' AND "purchase_line_id" IS NOT NULL AND "invoice_line_id" IS NULL) OR ("direction" = 'OUT' AND "invoice_line_id" IS NOT NULL AND "purchase_line_id" IS NULL)));
ALTER TABLE "purchase_lines" ADD CONSTRAINT "valid_purchase_amounts" CHECK ("quantity" > 0 AND "offer_percent" BETWEEN 0 AND 100 AND "entered_rate" >= 0 AND "total" >= 0);
ALTER TABLE "invoice_lines" ADD CONSTRAINT "valid_invoice_line_amounts" CHECK ("quantity" > 0 AND "sale_rate" > 0 AND "total" >= 0);
ALTER TABLE "invoices" ADD CONSTRAINT "positive_invoice_total" CHECK ("total" > 0);
ALTER TABLE "payments" ADD CONSTRAINT "positive_payment" CHECK ("amount" >= 0.01);
ALTER TABLE "expenses" ADD CONSTRAINT "positive_expense" CHECK ("amount" >= 1);
