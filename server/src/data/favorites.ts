/**
 * FAVORITES repository (DynamoDB)
 * Table: PK `userId`, SK `mealId`. The composite key gives us "one favorite per
 * (user, meal)" for free, and lets us list a user's favorites with a single
 * Query on the partition key.
 *
 * We return objects in the SAME snake_case shape the client already expects
 * (id, user_id, meal_id, meal_name, meal_thumb, note, created_at) so the React
 * code doesn't change. Here `id` IS the mealId (the route's :id param).
 */
import { GetCommand, PutCommand, QueryCommand, DeleteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, tables, nowIso } from "./client.js";

function shape(it: any) {
  return {
    id: it.mealId,
    user_id: it.userId,
    meal_id: it.mealId,
    meal_name: it.mealName,
    meal_thumb: it.mealThumb || "",
    note: it.note || "",
    created_at: it.createdAt,
  };
}

export const favorites = {
  async listByUser(userId: string) {
    const r = await ddb.send(
      new QueryCommand({
        TableName: tables.favorites,
        KeyConditionExpression: "userId = :u",
        ExpressionAttributeValues: { ":u": userId },
      })
    );
    return (r.Items || [])
      .map(shape)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)); // newest first
  },

  async getByUserMeal(userId: string, mealId: string) {
    const r = await ddb.send(
      new GetCommand({ TableName: tables.favorites, Key: { userId, mealId } })
    );
    return r.Item ? shape(r.Item) : undefined;
  },

  async create(userId: string, input: { mealId: string; mealName: string; mealThumb?: string; note?: string }) {
    const item = {
      userId,
      mealId: input.mealId,
      mealName: input.mealName,
      mealThumb: input.mealThumb || "",
      note: input.note || "",
      createdAt: nowIso(),
    };
    await ddb.send(new PutCommand({ TableName: tables.favorites, Item: item }));
    return shape(item);
  },

  // Returns the updated favorite, or null if it didn't exist (→ 404).
  async updateNote(userId: string, mealId: string, note: string) {
    try {
      const r = await ddb.send(
        new UpdateCommand({
          TableName: tables.favorites,
          Key: { userId, mealId },
          ConditionExpression: "attribute_exists(userId)",
          UpdateExpression: "SET note = :n",
          ExpressionAttributeValues: { ":n": note },
          ReturnValues: "ALL_NEW",
        })
      );
      return shape(r.Attributes);
    } catch (e: any) {
      if (e.name === "ConditionalCheckFailedException") return null;
      throw e;
    }
  },

  async remove(userId: string, mealId: string): Promise<boolean> {
    try {
      await ddb.send(
        new DeleteCommand({
          TableName: tables.favorites,
          Key: { userId, mealId },
          ConditionExpression: "attribute_exists(userId)",
        })
      );
      return true;
    } catch (e: any) {
      if (e.name === "ConditionalCheckFailedException") return false;
      throw e;
    }
  },
};
