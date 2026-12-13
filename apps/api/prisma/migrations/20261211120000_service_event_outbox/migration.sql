-- BP-01: transactional, source-bound service event outbox.
-- No backfill: pre-existing source history is not a new delivery instruction.
CREATE TABLE "service_event_outbox" (
  "sourceEventId" UUID PRIMARY KEY REFERENCES "service_request_events"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "state" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  "lastFailure" TEXT,
  CONSTRAINT "service_outbox_attempts" CHECK ("attempts" BETWEEN 0 AND 5),
  CONSTRAINT "service_outbox_failure" CHECK ("lastFailure" IS NULL OR "lastFailure" = 'internal_consumer_failed'),
  CONSTRAINT "service_outbox_state" CHECK (
    ("state" = 'pending' AND "attempts" < 5 AND "processedAt" IS NULL AND "failedAt" IS NULL AND
      (("attempts" = 0 AND "lastFailure" IS NULL) OR ("attempts" > 0 AND "lastFailure" IS NOT NULL))) OR
    ("state" = 'processed' AND "attempts" < 5 AND "processedAt" IS NOT NULL AND "failedAt" IS NULL AND "lastFailure" IS NULL) OR
    ("state" = 'dead' AND "attempts" = 5 AND "processedAt" IS NULL AND "failedAt" IS NOT NULL AND "lastFailure" IS NOT NULL)
  )
);
CREATE INDEX "service_event_outbox_state_availableAt_sourceEventId_idx" ON "service_event_outbox"("state","availableAt","sourceEventId");

-- Durable internal processing receipt, not a notification or business transition.
CREATE TABLE "service_event_receipts" (
  "sourceEventId" UUID PRIMARY KEY REFERENCES "service_event_outbox"("sourceEventId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "consumer" TEXT NOT NULL DEFAULT 'service_event_v1',
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_event_receipt_consumer" CHECK ("consumer" = 'service_event_v1')
);
CREATE FUNCTION service_event_receipt_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Service event receipts are append-only'; END $$;
CREATE TRIGGER service_event_receipt_immutable BEFORE UPDATE OR DELETE ON "service_event_receipts"
FOR EACH ROW EXECUTE FUNCTION service_event_receipt_immutable();

CREATE FUNCTION enqueue_service_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "service_event_outbox" ("sourceEventId") VALUES (NEW."id");
  RETURN NEW;
END $$;
CREATE TRIGGER enqueue_service_event AFTER INSERT ON "service_request_events"
FOR EACH ROW EXECUTE FUNCTION enqueue_service_event();

CREATE FUNCTION guard_service_event_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Outbox history cannot be deleted'; END IF;
  IF NEW."sourceEventId" IS DISTINCT FROM OLD."sourceEventId" OR OLD."state" <> 'pending'
    THEN RAISE EXCEPTION 'Outbox source and terminal state are immutable'; END IF;
  IF NEW."state" = 'processed' THEN
    IF NEW."attempts" <> OLD."attempts" OR NOT EXISTS (
      SELECT 1 FROM "service_event_receipts" WHERE "sourceEventId" = NEW."sourceEventId" AND "processedAt" = NEW."processedAt"
    ) THEN RAISE EXCEPTION 'Missing matching consumer receipt'; END IF;
  ELSIF NEW."attempts" <> OLD."attempts" + 1 THEN
    RAISE EXCEPTION 'Invalid outbox attempt transition';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_service_event_outbox BEFORE UPDATE OR DELETE ON "service_event_outbox"
FOR EACH ROW EXECUTE FUNCTION guard_service_event_outbox();

-- Both receipt and terminal processing state must commit together.
CREATE FUNCTION verify_service_event_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "service_event_outbox" WHERE "sourceEventId" = NEW."sourceEventId"
    AND "state" = 'processed' AND "processedAt" = NEW."processedAt")
  THEN RAISE EXCEPTION 'Consumer receipt requires processed outbox'; END IF;
  RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER verify_service_event_receipt AFTER INSERT ON "service_event_receipts"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_service_event_receipt();
