/**
 * LOCAL SERVER ENTRYPOINT
 * -----------------------
 * Imports the shared Express `app` and listens on a port for local development.
 * (In AWS, lambda.ts wraps the same app instead — see that file.)
 *
 * Data lives in DynamoDB (cloud-only). To run locally you must be authenticated
 * to AWS and have the table-name env vars set (point at your deployed dev
 * tables). There is no local database to migrate.
 */
import { app } from "./app.js";

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`\n🍽  Foodly API running at http://localhost:${PORT}`);
  console.log(`   Try: http://localhost:${PORT}/api/health\n`);
});
