ALTER TABLE orders ADD COLUMN items jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE orders ADD COLUMN served_at timestamp;
