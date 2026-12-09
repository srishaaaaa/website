-- Trending collections only keep pieces that still exist in the shop.
UPDATE store_settings
   SET value = jsonb_set(value, '{trending}', COALESCE((SELECT jsonb_agg(to_jsonb(t.slug)) FROM jsonb_array_elements_text(value->'trending') AS t(slug) WHERE EXISTS (SELECT 1 FROM products p WHERE p.slug = t.slug)), '[]'::jsonb))
 WHERE key = 'homepage' AND jsonb_typeof(value->'trending') = 'array';
