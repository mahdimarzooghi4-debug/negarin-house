import "dotenv/config";
import { Pool } from "pg";
import { processServiceEvent, serviceEventCounts } from "./service-event-outbox.js";
import { loadConfig } from "@negarin/config";
import { startNodeTelemetry } from "@negarin/observability";
import { createFoundationWorker, FOUNDATION_QUEUE } from "@negarin/queue";

const config = loadConfig();
const telemetry = await startNodeTelemetry("negarin-worker");
const worker = createFoundationWorker(config.REDIS_URL);

// Durable PostgreSQL outbox is authoritative; Redis remains available for the existing
// foundation queue. Polling recovers committed events even if Redis delivery is lost.
const pool = new Pool({ connectionString: config.DATABASE_URL, max: 2, connectionTimeoutMillis: 5000 });
pool.on("error", () => console.error(JSON.stringify({ event: "service.outbox.pool_error" })));
let stopped = false;
let running: Promise<void> | undefined;
let lastReport = 0;
async function drain() {
  if (stopped || running) return;
  running = (async () => {
    try {
      for (let i = 0; i < 50 && !stopped; i++) {
        const result = await processServiceEvent(pool);
        if (result === "idle") break;
        if (result === "dead" || result === "retry") console.warn(JSON.stringify({ event: "service.outbox." + result }));
      }
      if (!stopped && Date.now() - lastReport >= 60_000) {
        const counts = await serviceEventCounts(pool);
        console.info(JSON.stringify({ event: "service.outbox.counts", ...counts }));
        lastReport = Date.now();
      }
    } catch {
      console.error(JSON.stringify({ event: "service.outbox.processing_failed" }));
    }
  })();
  try { await running; } finally { running = undefined; }
}
const outboxTimer = setInterval(() => void drain(), 2000);
void drain();


worker.on("completed", (job) => {
  console.info(JSON.stringify({ event: "job.completed", queue: FOUNDATION_QUEUE, jobId: job.id }));
});

worker.on("failed", (job, error) => {
  console.error(
    JSON.stringify({
      event: "job.failed",
      queue: FOUNDATION_QUEUE,
      jobId: job?.id,
      error: error.message
    })
  );
});

worker.on("error", (error) => {
  console.error(JSON.stringify({ event: "worker.error", error: error.message }));
});

async function shutdown(): Promise<void> {
  if (stopped) return;
  stopped = true;
  clearInterval(outboxTimer);
  await running;
  await pool.end();
  await worker.close();
  await telemetry.shutdown();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
