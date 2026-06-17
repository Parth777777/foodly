/**
 * MEAL OVERRIDES repository (DynamoDB)
 * Table: PK `mealId`. Admin edits to read-only TheMealDB meals are stored here
 * and merged on top of the live data wherever a meal is shown.
 *
 * Includes the merge helpers (applyFull / applyCard) that used to live in
 * server/src/overrides.ts — now reading a DynamoDB record (ingredients stored as
 * a real list, not JSON text).
 */
import { GetCommand, PutCommand, DeleteCommand, ScanCommand, BatchGetCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, tables, nowIso } from "./client.js";

export interface OverrideRecord {
  mealId: string;
  name?: string;
  category?: string;
  area?: string;
  instructions?: string;
  imageUrl?: string;
  ingredients?: { name: string; measure: string }[];
  updatedBy?: string;
  updatedAt: string;
}

export const overridesRepo = {
  async get(mealId: string): Promise<OverrideRecord | undefined> {
    const r = await ddb.send(new GetCommand({ TableName: tables.overrides, Key: { mealId } }));
    return r.Item as OverrideRecord | undefined;
  },

  // BatchGet up to 100 ids at once (used to merge overrides into list results).
  async getMany(mealIds: string[]): Promise<Map<string, OverrideRecord>> {
    const map = new Map<string, OverrideRecord>();
    const unique = [...new Set(mealIds)];
    for (let i = 0; i < unique.length; i += 100) {
      const chunk = unique.slice(i, i + 100);
      if (chunk.length === 0) continue;
      const r = await ddb.send(
        new BatchGetCommand({
          RequestItems: { [tables.overrides]: { Keys: chunk.map((mealId) => ({ mealId })) } },
        })
      );
      for (const it of r.Responses?.[tables.overrides] || []) {
        map.set((it as OverrideRecord).mealId, it as OverrideRecord);
      }
    }
    return map;
  },

  async upsert(
    mealId: string,
    fields: Omit<OverrideRecord, "mealId" | "updatedAt">,
  ): Promise<void> {
    await ddb.send(
      new PutCommand({
        TableName: tables.overrides,
        Item: { mealId, ...fields, updatedAt: nowIso() },
      })
    );
  },

  async remove(mealId: string): Promise<boolean> {
    try {
      await ddb.send(
        new DeleteCommand({
          TableName: tables.overrides,
          Key: { mealId },
          ConditionExpression: "attribute_exists(mealId)",
        })
      );
      return true;
    } catch (e: any) {
      if (e.name === "ConditionalCheckFailedException") return false;
      throw e;
    }
  },

  async allIds(): Promise<string[]> {
    const r = await ddb.send(
      new ScanCommand({ TableName: tables.overrides, ProjectionExpression: "mealId" })
    );
    return (r.Items || []).map((i: any) => i.mealId);
  },
};

/** Merge an override onto a FULL meal object (detail / search results). */
export function applyFull<T extends Record<string, any>>(meal: T, ov?: OverrideRecord): T {
  if (!ov) return meal;
  return {
    ...meal,
    strMeal: ov.name ?? meal.strMeal,
    strCategory: ov.category ?? meal.strCategory,
    strArea: ov.area ?? meal.strArea,
    strInstructions: ov.instructions ?? meal.strInstructions,
    strMealThumb: ov.imageUrl ?? meal.strMealThumb,
    ingredients: ov.ingredients ?? meal.ingredients,
    isEdited: true,
  };
}

/** Merge an override onto a light grid CARD (only name + thumb matter there). */
export function applyCard<T extends Record<string, any>>(card: T, ov?: OverrideRecord): T {
  if (!ov) return card;
  return {
    ...card,
    strMeal: ov.name ?? card.strMeal,
    strMealThumb: ov.imageUrl ?? card.strMealThumb,
    isEdited: true,
  };
}
