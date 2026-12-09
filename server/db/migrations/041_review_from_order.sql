-- A customer can review a piece from their paid order even after the product itself has been deleted from the shop.
ALTER TABLE product_reviews ALTER COLUMN product_id DROP NOT NULL;
ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS order_item_id INT REFERENCES order_items(id) ON DELETE SET NULL;
ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS product_name TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS product_reviews_item_uniq ON product_reviews (order_item_id, user_id) WHERE order_item_id IS NOT NULL;
