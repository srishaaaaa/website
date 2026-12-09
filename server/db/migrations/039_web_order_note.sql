-- The bill note of a website order quoted its order number ("Website order DHMW…"). Point it at the new ORD-… number.
UPDATE pos_sales s
   SET notes = 'Website order ' || o.order_number
  FROM orders o
 WHERE s.web_order_id = o.id AND s.notes LIKE 'Website order %' AND s.notes <> 'Website order ' || o.order_number;
