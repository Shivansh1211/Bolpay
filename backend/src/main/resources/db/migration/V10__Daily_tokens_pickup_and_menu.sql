ALTER TABLE orders ADD COLUMN token_date date;
ALTER TABLE orders ADD COLUMN pickup_code varchar(6);
ALTER TABLE orders ADD COLUMN customer_key_hash varchar(64);
ALTER TABLE orders ADD COLUMN custom_amount boolean NOT NULL DEFAULT true;
CREATE UNIQUE INDEX uq_orders_daily_token ON orders(vendor_id, token_date, token)
    WHERE token_date IS NOT NULL;
CREATE TABLE vendor_token_days (
    vendor_id bigint NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    token_date date NOT NULL,
    sequence_value integer NOT NULL,
    PRIMARY KEY (vendor_id, token_date)
);
