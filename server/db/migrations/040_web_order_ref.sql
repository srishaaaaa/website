-- Website-order bills also keep the order number as their payment reference: use the new ORD-… number there too.
UPDATE pos_sales s SET payment_ref = o.order_number FROM orders o WHERE s.web_order_id = o.id AND s.payment_ref IS DISTINCT FROM o.order_number;
