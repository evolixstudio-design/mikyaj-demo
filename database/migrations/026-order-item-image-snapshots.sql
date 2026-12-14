BEGIN;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS product_image_url TEXT;
-- Older orders have no historical photo; retain the best current image once.
UPDATE order_items oi SET product_image_url=COALESCE(
  (SELECT NULLIF(v.image_url,'') FROM product_variants v WHERE v.id=oi.variant_id),
  (SELECT pi.cloudinary_url FROM product_images pi WHERE pi.product_id=oi.product_id AND NULLIF(pi.cloudinary_url,'') IS NOT NULL ORDER BY pi.image_order,pi.id LIMIT 1)
) WHERE oi.product_image_url IS NULL;
COMMIT;
