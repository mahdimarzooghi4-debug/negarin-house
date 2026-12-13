CREATE FUNCTION payment_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Payment events are append-only';
END $$;

CREATE TRIGGER payment_events_immutable
  BEFORE UPDATE OR DELETE ON "payment_events"
  FOR EACH ROW EXECUTE FUNCTION payment_events_immutable();

CREATE FUNCTION payment_receipts_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Payment receipts are immutable evidence';
END $$;

CREATE TRIGGER payment_receipts_immutable
  BEFORE UPDATE OR DELETE ON "payment_receipts"
  FOR EACH ROW EXECUTE FUNCTION payment_receipts_immutable();

CREATE FUNCTION product_inventory_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Product inventory history is append-only';
END $$;

CREATE TRIGGER product_inventory_events_immutable
  BEFORE UPDATE OR DELETE ON "product_inventory_events"
  FOR EACH ROW EXECUTE FUNCTION product_inventory_events_immutable();
