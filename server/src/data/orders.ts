/**
 * ORDERS repository (DynamoDB)
 * Table: PK `id` (uuid). GSI `UserIndex` (PK `userId`, SK `createdAt`).
 *
 * In SQLite we had orders + order_items (one-to-many) and a transaction. In
 * DynamoDB we EMBED the line items as a list attribute on the order item — one
 * write, no join, no transaction needed. We reshape to the client's snake_case
 * order (with an `items` array) so the UI is unchanged.
 */
import { GetCommand, PutCommand, QueryCommand, DeleteCommand, UpdateCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, tables, newId, nowIso } from "./client.js";

interface OrderItemInput { mealId: string; mealName: string; qty: number; price: number }

function shape(rec: any) {
  return {
    id: rec.id,
    user_id: rec.userId,
    status: rec.status,
    total: rec.total,
    created_at: rec.createdAt,
    items: (rec.items || []).map((it: any, i: number) => ({
      id: `${rec.id}-${i}`,
      order_id: rec.id,
      meal_id: it.mealId,
      meal_name: it.mealName,
      qty: it.qty,
      price: it.price,
    })),
  };
}

export const orders = {
  async create(userId: string, items: OrderItemInput[]) {
    const total = Number(items.reduce((s, it) => s + it.price * it.qty, 0).toFixed(2));
    const rec = { id: newId(), userId, status: "pending", total, items, createdAt: nowIso() };
    await ddb.send(new PutCommand({ TableName: tables.orders, Item: rec }));
    return shape(rec);
  },

  async listByUser(userId: string) {
    const r = await ddb.send(
      new QueryCommand({
        TableName: tables.orders,
        IndexName: "UserIndex",
        KeyConditionExpression: "userId = :u",
        ExpressionAttributeValues: { ":u": userId },
        ScanIndexForward: false,
      })
    );
    return (r.Items || []).map(shape);
  },

  // Raw record (with userId/status) — the route needs status+owner for the
  // state-machine check before updating.
  async getRaw(id: string) {
    const r = await ddb.send(new GetCommand({ TableName: tables.orders, Key: { id } }));
    return r.Item as any | undefined;
  },

  async get(id: string) {
    const rec = await this.getRaw(id);
    return rec ? shape(rec) : undefined;
  },

  async updateStatus(id: string, status: string) {
    const r = await ddb.send(
      new UpdateCommand({
        TableName: tables.orders,
        Key: { id },
        UpdateExpression: "SET #s = :s",
        ExpressionAttributeNames: { "#s": "status" },
        ExpressionAttributeValues: { ":s": status },
        ReturnValues: "ALL_NEW",
      })
    );
    return shape(r.Attributes);
  },

  async remove(id: string): Promise<void> {
    await ddb.send(new DeleteCommand({ TableName: tables.orders, Key: { id } }));
  },

  async count(): Promise<number> {
    const r = await ddb.send(new ScanCommand({ TableName: tables.orders, Select: "COUNT" }));
    return r.Count || 0;
  },

  async countByUser(userId: string): Promise<number> {
    const r = await ddb.send(
      new QueryCommand({
        TableName: tables.orders,
        IndexName: "UserIndex",
        KeyConditionExpression: "userId = :u",
        ExpressionAttributeValues: { ":u": userId },
        Select: "COUNT",
      })
    );
    return r.Count || 0;
  },
};
