/**
 * CREATE LOCAL DYNAMODB TABLES
 * ----------------------------
 * In the cloud, `serverless.yml` creates the tables. Locally (DynamoDB Local in
 * Docker) we create the SAME 7 tables here, with the same keys and GSIs, so the
 * app behaves identically. Idempotent: skips tables that already exist.
 *
 * Run with:  npm run ddb:tables   (uses DYNAMODB_ENDPOINT from server/.env)
 */
import {
  DynamoDBClient,
  CreateTableCommand,
  ListTablesCommand,
  type CreateTableCommandInput,
} from "@aws-sdk/client-dynamodb";
import { tables } from "../src/data/client.js";

const endpoint = process.env.DYNAMODB_ENDPOINT || "http://localhost:8000";
const region = process.env.AWS_REGION || "ap-south-1";

const client = new DynamoDBClient({
  region,
  endpoint,
  credentials: { accessKeyId: "local", secretAccessKey: "local" },
});

const PAY = "PAY_PER_REQUEST" as const;
const S = "S" as const;
const HASH = "HASH" as const;
const RANGE = "RANGE" as const;

const defs: CreateTableCommandInput[] = [
  {
    TableName: tables.users,
    BillingMode: PAY,
    AttributeDefinitions: [
      { AttributeName: "id", AttributeType: S },
      { AttributeName: "email", AttributeType: S },
    ],
    KeySchema: [{ AttributeName: "id", KeyType: HASH }],
    GlobalSecondaryIndexes: [
      {
        IndexName: "EmailIndex",
        KeySchema: [{ AttributeName: "email", KeyType: HASH }],
        Projection: { ProjectionType: "ALL" },
      },
    ],
  },
  {
    TableName: tables.favorites,
    BillingMode: PAY,
    AttributeDefinitions: [
      { AttributeName: "userId", AttributeType: S },
      { AttributeName: "mealId", AttributeType: S },
    ],
    KeySchema: [
      { AttributeName: "userId", KeyType: HASH },
      { AttributeName: "mealId", KeyType: RANGE },
    ],
  },
  {
    TableName: tables.reviews,
    BillingMode: PAY,
    AttributeDefinitions: [
      { AttributeName: "mealId", AttributeType: S },
      { AttributeName: "userId", AttributeType: S },
    ],
    KeySchema: [
      { AttributeName: "mealId", KeyType: HASH },
      { AttributeName: "userId", KeyType: RANGE },
    ],
  },
  {
    TableName: tables.recipes,
    BillingMode: PAY,
    AttributeDefinitions: [
      { AttributeName: "id", AttributeType: S },
      { AttributeName: "userId", AttributeType: S },
      { AttributeName: "createdAt", AttributeType: S },
    ],
    KeySchema: [{ AttributeName: "id", KeyType: HASH }],
    GlobalSecondaryIndexes: [
      {
        IndexName: "UserIndex",
        KeySchema: [
          { AttributeName: "userId", KeyType: HASH },
          { AttributeName: "createdAt", KeyType: RANGE },
        ],
        Projection: { ProjectionType: "ALL" },
      },
    ],
  },
  {
    TableName: tables.orders,
    BillingMode: PAY,
    AttributeDefinitions: [
      { AttributeName: "id", AttributeType: S },
      { AttributeName: "userId", AttributeType: S },
      { AttributeName: "createdAt", AttributeType: S },
    ],
    KeySchema: [{ AttributeName: "id", KeyType: HASH }],
    GlobalSecondaryIndexes: [
      {
        IndexName: "UserIndex",
        KeySchema: [
          { AttributeName: "userId", KeyType: HASH },
          { AttributeName: "createdAt", KeyType: RANGE },
        ],
        Projection: { ProjectionType: "ALL" },
      },
    ],
  },
  {
    TableName: tables.pantry,
    BillingMode: PAY,
    AttributeDefinitions: [
      { AttributeName: "userId", AttributeType: S },
      { AttributeName: "ingredient", AttributeType: S },
    ],
    KeySchema: [
      { AttributeName: "userId", KeyType: HASH },
      { AttributeName: "ingredient", KeyType: RANGE },
    ],
  },
  {
    TableName: tables.overrides,
    BillingMode: PAY,
    AttributeDefinitions: [{ AttributeName: "mealId", AttributeType: S }],
    KeySchema: [{ AttributeName: "mealId", KeyType: HASH }],
  },
];

async function main() {
  const existing = new Set((await client.send(new ListTablesCommand({})))?.TableNames || []);
  for (const def of defs) {
    if (existing.has(def.TableName!)) {
      console.log(`✓ ${def.TableName} (already exists)`);
      continue;
    }
    await client.send(new CreateTableCommand(def));
    console.log(`＋ created ${def.TableName}`);
  }
  console.log(`\nDone. Endpoint: ${endpoint}`);
}

main().catch((e) => {
  console.error("Failed to create tables:", e);
  process.exit(1);
});
