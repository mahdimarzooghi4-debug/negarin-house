CREATE TABLE "service_request_abandoned_commands" (
  "id" UUID NOT NULL,
  "createdByUserId" UUID NOT NULL,
  "idempotencyKey" UUID NOT NULL,
  "command" JSONB NOT NULL,
  "requestTraceId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_request_abandoned_commands_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_request_abandoned_commands_command_object" CHECK (jsonb_typeof("command") = 'object'),
  CONSTRAINT "service_request_abandoned_commands_creator_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "identity_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "service_request_abandoned_creator_idem_key"
  ON "service_request_abandoned_commands"("createdByUserId", "idempotencyKey");
CREATE INDEX "service_request_abandoned_commands_createdAt_id_idx"
  ON "service_request_abandoned_commands"("createdAt", "id");

CREATE FUNCTION service_request_abandonment_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Service request abandonment markers are append-only';
END $$;
CREATE TRIGGER service_request_abandonment_immutable
  BEFORE UPDATE OR DELETE ON "service_request_abandoned_commands"
  FOR EACH ROW EXECUTE FUNCTION service_request_abandonment_immutable();
