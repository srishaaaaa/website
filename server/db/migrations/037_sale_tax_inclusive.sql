-- A bill whose prices include GST: remembered so editing the bill can work from the real (GST-inclusive) prices.
ALTER TABLE pos_sales ADD COLUMN IF NOT EXISTS tax_inclusive BOOLEAN NOT NULL DEFAULT false;
