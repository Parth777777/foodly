/**
 * PANTRY repository (DynamoDB)
 * Table: PK `userId`, SK `ingredient`. Composite key enforces uniqueness per
 * user, and a Query by userId lists the pantry. `id` is the ingredient (route :id).
 */
import { PutCommand, QueryCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, tables, nowIso } from "./client.js";

function shape(it: any) {
  return { id: it.ingredient, user_id: it.userId, ingredient: it.ingredient, created_at: it.createdAt };
}

export const pantry = {
  async listByUser(userId: string) {
    const r = await ddb.send(
      new QueryCommand({
        TableName: tables.pantry,
        KeyConditionExpression: "userId = :u",
        ExpressionAttributeValues: { ":u": userId },
      })
    );
    return (r.Items || []).map(shape).sort((a, b) => a.ingredient.localeCompare(b.ingredient));
  },

  // Returns the created item, or null if that ingredient already exists (→ 409).
  async create(userId: string, ingredient: string) {
    const item = { userId, ingredient, createdAt: nowIso() };
    try {
      await ddb.send(
        new PutCommand({
          TableName: tables.pantry,
          Item: item,
          ConditionExpression: "attribute_not_exists(userId)", // no item with this PK+SK yet
        })
      );
      return shape(item);
    } catch (e: any) {
      if (e.name === "ConditionalCheckFailedException") return null;
      throw e;
    }
  },

  async remove(userId: string, ingredient: string): Promise<boolean> {
    try {
      await ddb.send(
        new DeleteCommand({
          TableName: tables.pantry,
          Key: { userId, ingredient },
          ConditionExpression: "attribute_exists(userId)",
        })
      );
      return true;
    } catch (e: any) {
      if (e.name === "ConditionalCheckFailedException") return false;
      throw e;
    }
  },

  async ingredients(userId: string): Promise<string[]> {
    const items = await this.listByUser(userId);
    return items.map((i) => i.ingredient);
  },
};
