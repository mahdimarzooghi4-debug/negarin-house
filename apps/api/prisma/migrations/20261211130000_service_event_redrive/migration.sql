-- Preserve every terminal failure before explicitly opening a new processing generation.
ALTER TABLE "service_event_outbox" ADD COLUMN "generation" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "service_event_outbox" ADD CONSTRAINT "service_outbox_generation_valid" CHECK ("generation">=0);
CREATE TABLE "service_event_redrives" (
  "id" UUID PRIMARY KEY,
  "sourceEventId" UUID NOT NULL REFERENCES "service_event_outbox"("sourceEventId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "generation" INTEGER NOT NULL CHECK ("generation">0),
  "idempotencyKey" UUID NOT NULL,
  "actorUserId" UUID NOT NULL REFERENCES "identity_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reason" TEXT NOT NULL CHECK (char_length("reason") BETWEEN 1 AND 1000 AND btrim("reason")="reason"),
  "priorFailedAt" TIMESTAMP(3) NOT NULL,
  "priorAttempts" INTEGER NOT NULL CHECK ("priorAttempts"=5),
  "priorFailure" TEXT NOT NULL CHECK ("priorFailure"='internal_consumer_failed'),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("sourceEventId","generation"),
  UNIQUE ("sourceEventId","idempotencyKey")
);

CREATE OR REPLACE FUNCTION guard_service_event_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Outbox history cannot be deleted'; END IF;
  IF NEW."sourceEventId" IS DISTINCT FROM OLD."sourceEventId" THEN RAISE EXCEPTION 'Outbox source is immutable'; END IF;
  IF OLD."state"='dead' AND NEW."state"='pending' THEN
    IF NEW."generation"<>OLD."generation"+1 OR NEW."attempts"<>0 OR NEW."lastFailure" IS NOT NULL OR
      NEW."processedAt" IS NOT NULL OR NEW."failedAt" IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM "service_event_redrives" r WHERE r."sourceEventId"=OLD."sourceEventId"
          AND r."generation"=NEW."generation" AND r."priorFailedAt"=OLD."failedAt"
          AND r."priorAttempts"=OLD."attempts" AND r."priorFailure"=OLD."lastFailure"
          AND r."createdAt"=NEW."availableAt"
      ) THEN RAISE EXCEPTION 'Redrive requires exact audited failure'; END IF;
    RETURN NEW;
  END IF;
  IF OLD."state"<>'pending' OR NEW."generation"<>OLD."generation" THEN
    RAISE EXCEPTION 'Outbox terminal state or generation is immutable';
  END IF;
  IF NEW."state"='processed' THEN
    IF NEW."attempts"<>OLD."attempts" OR NOT EXISTS (
      SELECT 1 FROM "service_event_receipts" WHERE "sourceEventId"=NEW."sourceEventId" AND "processedAt"=NEW."processedAt"
    ) THEN RAISE EXCEPTION 'Missing matching consumer receipt'; END IF;
  ELSIF NEW."attempts"<>OLD."attempts"+1 THEN RAISE EXCEPTION 'Invalid outbox attempt transition';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION validate_service_event_redrive() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o "service_event_outbox"%ROWTYPE;
BEGIN
  SELECT * INTO o FROM "service_event_outbox" WHERE "sourceEventId"=NEW."sourceEventId" FOR UPDATE;
  IF NOT FOUND OR o."state"<>'dead' OR NEW."generation"<>o."generation"+1
    OR NEW."priorFailedAt" IS DISTINCT FROM o."failedAt" OR NEW."priorAttempts"<>o."attempts"
    OR NEW."priorFailure" IS DISTINCT FROM o."lastFailure"
    OR EXISTS (SELECT 1 FROM "service_event_receipts" WHERE "sourceEventId"=NEW."sourceEventId")
    THEN RAISE EXCEPTION 'Redrive source is not the expected terminal failure'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_service_event_redrive BEFORE INSERT ON "service_event_redrives"
FOR EACH ROW EXECUTE FUNCTION validate_service_event_redrive();

CREATE FUNCTION apply_service_event_redrive() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "service_event_outbox" SET "state"='pending',"generation"=NEW."generation",
    "attempts"=0,"availableAt"=NEW."createdAt","processedAt"=NULL,"failedAt"=NULL,"lastFailure"=NULL
    WHERE "sourceEventId"=NEW."sourceEventId";
  RETURN NEW;
END $$;
CREATE TRIGGER apply_service_event_redrive AFTER INSERT ON "service_event_redrives"
FOR EACH ROW EXECUTE FUNCTION apply_service_event_redrive();

CREATE FUNCTION service_event_redrive_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Redrive audit is append-only'; END $$;
CREATE TRIGGER service_event_redrive_immutable BEFORE UPDATE OR DELETE ON "service_event_redrives"
FOR EACH ROW EXECUTE FUNCTION service_event_redrive_immutable();
