/**
 * Tiny helpers shared by route handlers.
 */
import type { Request, Response, NextFunction } from "express";
import { z, type ZodTypeAny } from "zod";

/**
 * asyncHandler — wraps an async route handler so any thrown error / rejected
 * promise is forwarded to Express's error handler via next(err). With DynamoDB
 * our handlers are async (every query awaits the network), and Express 4 doesn't
 * catch async errors on its own — this little wrapper does.
 *
 *     router.get("/", ah(async (req, res) => { ... }))
 */
export const ah =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Validate `data` against a zod schema. On success returns the typed value.
 * On failure it writes a 400 response and returns `undefined`, so callers do:
 *
 *     const body = parse(schema, req.body, res);
 *     if (!body) return;   // validation already responded with 400
 *
 * This is the SERVER-side trust boundary — even if the client skipped its own
 * checks (or someone used curl), bad data is rejected here.
 */
// `z.output<S>` is the PARSED type (after defaults are applied), e.g. an
// ingredient's `measure` is a definite `string`, not `string | undefined`.
export function parse<S extends ZodTypeAny>(
  schema: S,
  data: unknown,
  res: Response
): z.output<S> | undefined {
  const result = schema.safeParse(data);
  if (!result.success) {
    res.status(400).json({
      error: "Validation failed",
      issues: result.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
    return undefined;
  }
  return result.data;
}
