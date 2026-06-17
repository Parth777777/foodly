/**
 * ORDERS  — PROTECTED CRUD with a STATUS STATE MACHINE, now on DynamoDB.
 *   GET    /api/orders        read my orders (each with its embedded items)
 *   POST   /api/orders        CREATE an order from cart items (checkout)
 *   PATCH  /api/orders/:id    UPDATE status (advance step, or cancel)
 *   DELETE /api/orders/:id    DELETE an order
 *
 * In DynamoDB the line items are stored as an embedded list on the order item,
 * so there's no join and no need for a transaction.
 */
import { Router } from "express";
import { orders } from "../data/orders.js";
import { requireAuth } from "../auth.js";
import { parse, ah } from "../util.js";
import { createOrderSchema, updateOrderSchema, type OrderStatus } from "@shared/schemas";

export const ordersRouter = Router();
ordersRouter.use(requireAuth);

// Allowed "next" statuses from each status (the state machine).
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ["preparing", "cancelled"],
  preparing: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

ordersRouter.get(
  "/",
  ah(async (req, res) => {
    res.json({ orders: await orders.listByUser(req.user!.sub) });
  })
);

ordersRouter.post(
  "/",
  ah(async (req, res) => {
    const body = parse(createOrderSchema, req.body, res);
    if (!body) return;
    const order = await orders.create(req.user!.sub, body.items);
    res.status(201).json({ order });
  })
);

ordersRouter.patch(
  "/:id",
  ah(async (req, res) => {
    const body = parse(updateOrderSchema, req.body, res);
    if (!body) return;

    const current = await orders.getRaw(req.params.id);
    if (!current || current.userId !== req.user!.sub) {
      return res.status(404).json({ error: "Order not found" });
    }
    if (!NEXT[current.status as OrderStatus].includes(body.status)) {
      return res
        .status(400)
        .json({ error: `Cannot change status from "${current.status}" to "${body.status}"` });
    }
    res.json({ order: await orders.updateStatus(req.params.id, body.status) });
  })
);

ordersRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const current = await orders.getRaw(req.params.id);
    if (!current || current.userId !== req.user!.sub) {
      return res.status(404).json({ error: "Order not found" });
    }
    await orders.remove(req.params.id);
    res.status(204).end();
  })
);
