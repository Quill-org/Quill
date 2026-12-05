import { auditProductionEnvironment } from "../src/server/lib/env/production.ts";

const report = auditProductionEnvironment(process.env);

console.log("[Quill Production Env Audit] Summary:", report.summary);

if (report.warnings.length > 0) {
  console.warn("\nWarnings:");
  for (const w of report.warnings) {
    console.warn(`- ${w}`);
  }
}

if (report.errors.length > 0) {
  console.error("\nBlocking Errors:");
  for (const e of report.errors) {
    console.error(`- ${e}`);
  }
  process.exit(1);
}

console.log("\nAll required production environment invariants passed.");
