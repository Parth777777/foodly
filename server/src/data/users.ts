/**
 * USERS repository (DynamoDB)
 * Table: PK `id`. GSI `EmailIndex` (PK `email`) for login/lookup-by-email.
 *
 * DynamoDB has no SQL — we use:
 *   GetCommand   = read one item by primary key      (≈ SELECT ... WHERE id=?)
 *   QueryCommand = read by a key/index               (≈ SELECT ... WHERE email=?)
 *   ScanCommand  = read the whole table              (≈ SELECT * ...; use sparingly)
 *   PutCommand   = insert/replace one item           (≈ INSERT/REPLACE)
 */
import { GetCommand, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, tables, newId, nowIso } from "./client.js";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  role: string;
  createdAt: string;
}

export const users = {
  async getById(id: string): Promise<UserRecord | undefined> {
    const r = await ddb.send(new GetCommand({ TableName: tables.users, Key: { id } }));
    return r.Item as UserRecord | undefined;
  },

  async getByEmail(email: string): Promise<UserRecord | undefined> {
    const r = await ddb.send(
      new QueryCommand({
        TableName: tables.users,
        IndexName: "EmailIndex",
        KeyConditionExpression: "email = :e",
        ExpressionAttributeValues: { ":e": email },
        Limit: 1,
      })
    );
    return r.Items?.[0] as UserRecord | undefined;
  },

  // Used to decide if the very first registered user should become admin.
  async isEmpty(): Promise<boolean> {
    const r = await ddb.send(new ScanCommand({ TableName: tables.users, Select: "COUNT", Limit: 1 }));
    return (r.Count || 0) === 0;
  },

  async count(): Promise<number> {
    const r = await ddb.send(new ScanCommand({ TableName: tables.users, Select: "COUNT" }));
    return r.Count || 0;
  },

  async create(input: {
    email: string;
    passwordHash: string;
    displayName: string;
    role: string;
  }): Promise<UserRecord> {
    const rec: UserRecord = {
      id: newId(),
      email: input.email,
      passwordHash: input.passwordHash,
      displayName: input.displayName,
      role: input.role,
      createdAt: nowIso(),
    };
    await ddb.send(new PutCommand({ TableName: tables.users, Item: rec }));
    return rec;
  },

  async listAll(): Promise<UserRecord[]> {
    const r = await ddb.send(new ScanCommand({ TableName: tables.users }));
    return (r.Items || []) as UserRecord[];
  },
};
