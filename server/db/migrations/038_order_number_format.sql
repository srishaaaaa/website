-- Website order numbers now read ORD-2026-XXXXX. Rename the existing DH… ones (year from the order date, five characters from the old number).
UPDATE orders
   SET order_number = 'ORD-' || to_char(created_at, 'YYYY') || '-' || upper(substr(md5(id::text || order_number), 1, 5))
 WHERE order_number NOT LIKE 'ORD-%';
