/**
 * DYNAMODB CLIENT + TABLE NAMES
 * -----------------------------
 * We talk to DynamoDB through the AWS SDK v3 "DocumentClient" (lib-dynamodb),
 * which lets us use plain JS objects instead of DynamoDB's typed attribute
 * format ({ S: "..." }). The low-level marshalling is handled for us.
 *
 * Table names are injected via environment variables by the Serverless
 * Framework at deploy time (see serverless.yml). Locally you set the same env
 * vars (e.g. in server/.env) pointing at your deployed dev tables — this is the
 * "cloud-only DynamoDB" choice: there is no local database.
 *
 * Region comes from AWS_REGION (Lambda sets this automatically) or falls back to
 * ap-south-1 for local runs.
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

const region = process.env.AWS_REGION || "ap-south-1";

// An optional custom endpoint. Set DYNAMODB_ENDPOINT=http://localhost:8000 to
// run against DynamoDB Local (Docker) — no AWS account needed. In the cloud
// this is unset and the SDK uses real DynamoDB + the Lambda's IAM credentials.
const endpoint = process.env.DYNAMODB_ENDPOINT || undefined;

const base = new DynamoDBClient({
  region,
  ...(endpoint
    ? {
        endpoint,
        // DynamoDB Local ignores these, but the SDK insists on *some* creds.
        credentials: { accessKeyId: "local", secretAccessKey: "local" },
      }
    : {}),
});

// removeUndefinedValues lets us pass objects with optional fields without
// DynamoDB complaining about `undefined`.
export const ddb = DynamoDBDocumentClient.from(base, {
  marshallOptions: { removeUndefinedValues: true },
});

// The 7 table names. Serverless sets these env vars; the fallbacks keep things
// working with a simple naming convention if you create tables by hand.
export const tables = {
  users: process.env.USERS_TABLE || "foodly-dev-users",
  favorites: process.env.FAVORITES_TABLE || "foodly-dev-favorites",
  reviews: process.env.REVIEWS_TABLE || "foodly-dev-reviews",
  recipes: process.env.RECIPES_TABLE || "foodly-dev-recipes",
  orders: process.env.ORDERS_TABLE || "foodly-dev-orders",
  pantry: process.env.PANTRY_TABLE || "foodly-dev-pantry",
  overrides: process.env.OVERRIDES_TABLE || "foodly-dev-overrides",
};

// Small helper: a sortable, unique id (timestamp prefix keeps GSI ranges tidy).
export function newId(): string {
  return `${Date.now().toString(36)}-${crypto.randomUUID()}`;
}

// ISO timestamp helper (DynamoDB has no native date type; we store ISO strings).
export function nowIso(): string {
  return new Date().toISOString();
}
