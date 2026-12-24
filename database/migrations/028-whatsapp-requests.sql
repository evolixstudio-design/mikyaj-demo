BEGIN;
-- Some restored databases predate receipt snapshots. Leave historical items intact.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS product_image_url TEXT;
CREATE TABLE IF NOT EXISTS whatsapp_requests (
 reference TEXT PRIMARY KEY,
 request_key UUID UNIQUE NOT NULL,
 items JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 order_id INTEGER UNIQUE REFERENCES orders(id),
 recorded_at TIMESTAMPTZ,
 recorded_by INTEGER REFERENCES admin_users(id)
);
CREATE INDEX IF NOT EXISTS whatsapp_requests_created ON whatsapp_requests(created_at);
COMMIT;
