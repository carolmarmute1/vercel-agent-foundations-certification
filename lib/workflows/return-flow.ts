import { FatalError } from "workflow";
import {
  ApiRequestError,
  createReturn,
  getOrder,
  notifyReturnInProcess,
  preauthorizeRefund,
} from "@/lib/api";

/**
 * Definitive API failures (4xx other than 408/429) must not be retried:
 * wrap them in FatalError. Network errors, 5xx, 408 and 429 are rethrown
 * as-is so the step is retried automatically.
 */
function rethrow(err: unknown, what: string): never {
  if (err instanceof ApiRequestError) {
    const definitive =
      err.status >= 400 &&
      err.status < 500 &&
      err.status !== 408 &&
      err.status !== 429;
    if (definitive) {
      throw new FatalError(`${what}: ${err.message} (HTTP ${err.status})`);
    }
    throw new Error(`${what}: ${err.message} (HTTP ${err.status || "network"})`);
  }
  throw err;
}

async function getOrderStep(orderId: string) {
  "use step";
  try {
    return await getOrder(orderId);
  } catch (err) {
    rethrow(err, "Could not load order");
  }
}

async function notifyReturnInProcessStep(orderId: string) {
  "use step";
  await notifyReturnInProcess(orderId);
}

async function preauthorizeRefundStep(orderId: string) {
  "use step";
  try {
    return await preauthorizeRefund(orderId);
  } catch (err) {
    rethrow(err, "Could not pre-authorize refund");
  }
}

async function createReturnStep(
  orderId: string,
  items: { productId: string; quantity: number }[],
  reason: string,
) {
  "use step";
  try {
    return await createReturn({ orderId, items, reason });
  } catch (err) {
    rethrow(err, "Could not create return");
  }
}

/**
 * Each side effect is its own step: a failure retries only that step; steps
 * that already finished are replayed from the event log, never re-executed.
 */
export async function returnFlow(orderId: string, reason: string) {
  "use workflow";

  const order = await getOrderStep(orderId);
  await notifyReturnInProcessStep(orderId);
  await preauthorizeRefundStep(orderId);
  const ret = await createReturnStep(
    orderId,
    order.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
    reason,
  );

  return { orderId, returnId: ret.id };
}
