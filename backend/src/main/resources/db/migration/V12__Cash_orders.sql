DROP INDEX IF EXISTS uq_orders_active_vendor_token;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
    CHECK (status IN ('PENDING','PAID','EXPIRED','FLAGGED','LATE_PAID','CASH'));
