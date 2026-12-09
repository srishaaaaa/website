-- A review written from an order keeps the piece's photo, so it still shows after the product is removed from the shop.
ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS product_image TEXT;
