/**
 * CUSTOM RECIPES repository (DynamoDB)
 * Table: PK `id` (uuid). GSI `UserIndex` (PK `userId`, SK `createdAt`) to list a
 * user's recipes newest-first. Admin "list all" uses a Scan (fine at this scale).
 * Owner name/email are DENORMALIZED so the admin table needs no join.
 */
import { GetCommand, PutCommand, QueryCommand, DeleteCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, tables, newId, nowIso } from "./client.js";

export interface RecipeRecord {
  id: string;
  userId: string;
  name: string;
  category: string;
  area: string;
  instructions: string;
  imageUrl: string;
  ingredients: { name: string; measure: string }[];
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
}

export const recipes = {
  async getById(id: string): Promise<RecipeRecord | undefined> {
    const r = await ddb.send(new GetCommand({ TableName: tables.recipes, Key: { id } }));
    return r.Item as RecipeRecord | undefined;
  },

  async listByUser(userId: string): Promise<RecipeRecord[]> {
    const r = await ddb.send(
      new QueryCommand({
        TableName: tables.recipes,
        IndexName: "UserIndex",
        KeyConditionExpression: "userId = :u",
        ExpressionAttributeValues: { ":u": userId },
        ScanIndexForward: false, // newest first (by createdAt sort key)
      })
    );
    return (r.Items || []) as RecipeRecord[];
  },

  async listAll(): Promise<RecipeRecord[]> {
    const r = await ddb.send(new ScanCommand({ TableName: tables.recipes }));
    return ((r.Items || []) as RecipeRecord[]).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  },

  async count(): Promise<number> {
    const r = await ddb.send(new ScanCommand({ TableName: tables.recipes, Select: "COUNT" }));
    return r.Count || 0;
  },

  async create(
    userId: string,
    owner: { name: string; email: string },
    input: {
      name: string;
      category?: string;
      area?: string;
      instructions: string;
      imageUrl?: string;
      ingredients: { name: string; measure: string }[];
    }
  ): Promise<RecipeRecord> {
    const rec: RecipeRecord = {
      id: newId(),
      userId,
      name: input.name,
      category: input.category || "Misc",
      area: input.area || "Unknown",
      instructions: input.instructions,
      imageUrl: input.imageUrl || "",
      ingredients: input.ingredients,
      ownerName: owner.name,
      ownerEmail: owner.email,
      createdAt: nowIso(),
    };
    await ddb.send(new PutCommand({ TableName: tables.recipes, Item: rec }));
    return rec;
  },

  // Full replace of the editable fields (ownership is checked in the route).
  async update(
    existing: RecipeRecord,
    input: {
      name: string;
      category?: string;
      area?: string;
      instructions: string;
      imageUrl?: string;
      ingredients: { name: string; measure: string }[];
    }
  ): Promise<RecipeRecord> {
    const rec: RecipeRecord = {
      ...existing,
      name: input.name,
      category: input.category || "Misc",
      area: input.area || "Unknown",
      instructions: input.instructions,
      imageUrl: input.imageUrl || "",
      ingredients: input.ingredients,
    };
    await ddb.send(new PutCommand({ TableName: tables.recipes, Item: rec }));
    return rec;
  },

  async remove(id: string): Promise<void> {
    await ddb.send(new DeleteCommand({ TableName: tables.recipes, Key: { id } }));
  },
};
