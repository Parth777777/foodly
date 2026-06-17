/**
 * REVIEWS repository (DynamoDB)
 * Table: PK `mealId`, SK `userId`.
 *   - Query by mealId → all reviews for a meal (list + aggregate).
 *   - Key (mealId,userId) → one review per user per meal (enforced by the key).
 * We DENORMALIZE the author's display name onto each review so the list needs no
 * join. `id` is the composite "mealId#userId" (used in PATCH/DELETE routes).
 */
import { GetCommand, PutCommand, QueryCommand, DeleteCommand, UpdateCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, tables, nowIso } from "./client.js";

function shape(it: any) {
  return {
    id: `${it.mealId}#${it.userId}`,
    user_id: it.userId,
    meal_id: it.mealId,
    rating: it.rating,
    comment: it.comment || "",
    author: it.author || "Someone",
    created_at: it.createdAt,
  };
}

export const reviews = {
  async listByMeal(mealId: string) {
    const r = await ddb.send(
      new QueryCommand({
        TableName: tables.reviews,
        KeyConditionExpression: "mealId = :m",
        ExpressionAttributeValues: { ":m": mealId },
      })
    );
    return (r.Items || []).map(shape).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  },

  async getByUserMeal(mealId: string, userId: string) {
    const r = await ddb.send(new GetCommand({ TableName: tables.reviews, Key: { mealId, userId } }));
    return r.Item ? shape(r.Item) : undefined;
  },

  // Average rating + count for a meal (DynamoDB has no AVG, so we compute it).
  async summary(mealId: string) {
    const r = await ddb.send(
      new QueryCommand({
        TableName: tables.reviews,
        KeyConditionExpression: "mealId = :m",
        ExpressionAttributeValues: { ":m": mealId },
        ProjectionExpression: "rating",
      })
    );
    const items = r.Items || [];
    const count = items.length;
    const avg = count ? Number((items.reduce((s, i: any) => s + i.rating, 0) / count).toFixed(1)) : 0;
    return { count, avg };
  },

  async create(userId: string, author: string, input: { mealId: string; rating: number; comment?: string }) {
    const item = {
      mealId: input.mealId,
      userId,
      rating: input.rating,
      comment: input.comment || "",
      author,
      createdAt: nowIso(),
    };
    await ddb.send(new PutCommand({ TableName: tables.reviews, Item: item }));
    return shape(item);
  },

  async update(mealId: string, userId: string, input: { rating: number; comment?: string }) {
    try {
      const r = await ddb.send(
        new UpdateCommand({
          TableName: tables.reviews,
          Key: { mealId, userId },
          ConditionExpression: "attribute_exists(mealId)",
          UpdateExpression: "SET rating = :r, comment = :c",
          ExpressionAttributeValues: { ":r": input.rating, ":c": input.comment || "" },
          ReturnValues: "ALL_NEW",
        })
      );
      return shape(r.Attributes);
    } catch (e: any) {
      if (e.name === "ConditionalCheckFailedException") return null;
      throw e;
    }
  },

  async count(): Promise<number> {
    const r = await ddb.send(new ScanCommand({ TableName: tables.reviews, Select: "COUNT" }));
    return r.Count || 0;
  },

  async remove(mealId: string, userId: string): Promise<boolean> {
    try {
      await ddb.send(
        new DeleteCommand({
          TableName: tables.reviews,
          Key: { mealId, userId },
          ConditionExpression: "attribute_exists(mealId)",
        })
      );
      return true;
    } catch (e: any) {
      if (e.name === "ConditionalCheckFailedException") return false;
      throw e;
    }
  },
};
