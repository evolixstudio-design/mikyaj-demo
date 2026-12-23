BEGIN;
-- Keep existing delivery areas, fees and estimates; change only the threshold.
UPDATE store_settings
SET value=jsonb_set(value,'{free_threshold}','25'::jsonb), updated_at=NOW()
WHERE key='delivery' AND value->'free_threshold' IS DISTINCT FROM '25'::jsonb;

-- Update the existing hero's saved English/Arabic SEO copy, including its draft.
UPDATE store_settings
SET value=jsonb_set(
  replace(replace(value::text,
    'Free Kuwait delivery on orders of 10 KWD or more.',
    'Free Kuwait delivery on orders of 25 KWD or more.'),
    'توصيل مجاني للطلبات بقيمة 10 د.ك أو أكثر.',
    'توصيل مجاني للطلبات بقيمة 25 د.ك أو أكثر.')::jsonb,
  '{revision}',to_jsonb(COALESCE((value->>'revision')::integer,0)+1)),
  updated_at=NOW()
WHERE key='banners' AND (
  value::text LIKE '%Free Kuwait delivery on orders of 10 KWD or more.%'
  OR value::text LIKE '%توصيل مجاني للطلبات بقيمة 10 د.ك أو أكثر.%');

-- Keep the three published launch guides consistent with the quote calculation.
UPDATE blog_posts
SET body_en=replace(replace(replace(body_en,'10 KWD','25 KWD'),
    'subtotal after discounts reaches','subtotal before discounts reaches'),
    '25 KWD after discounts','25 KWD before discounts'),
  body_ar=replace(replace(replace(body_ar,'10 د.ك','25 د.ك'),
    'المنتجات بعد الخصومات 25 د.ك','المنتجات قبل الخصومات 25 د.ك'),
    '25 د.ك بعد الخصومات','25 د.ك قبل الخصومات'),
  updated_at=NOW()
WHERE slug IN ('everyday-makeup-bag-kuwait','lipstick-and-lip-liner-guide','beauty-shopping-mubarakiyah-kuwait')
  AND (body_en LIKE '%10 KWD%' OR body_ar LIKE '%10 د.ك%');
COMMIT;
