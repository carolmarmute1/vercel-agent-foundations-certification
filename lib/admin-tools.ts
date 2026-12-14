/**
 * Read-only back-office tools for the admin agent.
 *
 * Isolated from the storefront agent: nothing here is imported by
 * lib/agent.ts, lib/shopping-config.ts or the shop chat workflow. Every tool
 * only reads; none writes, and none fabricates data on failure (an `error`
 * field and an empty result are returned instead).
 */
import {
  tool,
  type InferUITools,
  type UIDataTypes,
  type UIMessage,
  type UIToolInvocation,
} from "ai";
import { z } from "zod";
import {
  ApiRequestError,
  getBackOfficeReturns,
  getBackOfficeSales,
  getBackOfficeStock,
  getBackOfficeSupportTickets,
} from "@/lib/api";
import { getAllCategories, searchProducts } from "@/lib/tools";
import { appendMemory, MAX_COMMAND_CHARS, MAX_MEMORY_ENTRY_CHARS, runInSandbox } from "@/lib/sandbox";

// Generic messages only: no upstream URLs, bodies or stack traces.
function adminError(err: unknown): string {
  if (err instanceof ApiRequestError && err.status === 404) {
    return "No data was found for that request.";
  }
  if (err instanceof ApiRequestError && err.status >= 400 && err.status < 500) {
    return "The back-office API rejected the request. Check the filters and try again.";
  }
  return "The back-office API is unavailable right now. Try again later.";
}

const dateParam = z
  .string()
  .trim()
  .max(40)
  .refine((v) => /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v)), {
    message: "Use ISO 8601 or YYYY-MM-DD.",
  });

const from = dateParam
  .optional()
  .describe('ISO 8601 or YYYY-MM-DD. Defaults to 30 days before "to". For vague windows pick a sensible range and state it.');
const to = dateParam.optional().describe("ISO 8601 or YYYY-MM-DD. Defaults to now.");
const DEFAULT_LIMIT = 25; // API default for tickets and returns
const limit = z
  .number()
  .int()
  .min(1)
  .max(500)
  .optional()
  .describe("Max rows, 1-500 (default 25). These endpoints have no pages: if truncated is true, narrow the date range or raise the limit.");

export const getSupportTickets = tool({
  description:
    "List support tickets from the back office in a date range (status, priority, category, assignee, related order/return). Read-only. History covers about 180 days. No pagination: use `truncated` and narrow the range. Summarize; do not dump rows.",
  inputSchema: z.object({
    from,
    to,
    status: z.enum(["open", "pending", "resolved", "closed"]).optional(),
    priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
    category: z
      .enum(["shipping", "returns", "product_quality", "sizing", "billing", "payment", "account", "other"])
      .optional(),
    assignee: z.string().trim().min(1).max(50).optional().describe("Staff username. Excludes unassigned tickets when set."),
    limit,
  }),
  execute: async (input) => {
    "use step";
    try {
      const { data, meta } = await getBackOfficeSupportTickets(input);
      return {
        count: data.length,
        // Customer email is intentionally left out (minimal personal data).
        tickets: data.map((t) => ({
          id: t.id,
          subject: t.subject,
          status: t.status,
          priority: t.priority,
          category: t.category,
          assignee: t.assignee,
          relatedOrderId: t.relatedOrderId,
          relatedReturnId: t.relatedReturnId,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
          lastMessageAt: t.lastMessageAt,
        })),
        range: { from: meta.from, to: meta.to },
        limit: input.limit ?? DEFAULT_LIMIT,
        // The API has no pagination here: a full page may hide older rows.
        truncated: data.length >= (input.limit ?? DEFAULT_LIMIT),
      };
    } catch (err) {
      return { count: 0, tickets: [], error: adminError(err) };
    }
  },
});

export const getReturnsHistory = tool({
  description:
    "List historical returns in a date range, filterable by status (pending/processing/completed) and decision (approved/rejected/needs_info). Each row has items, reason, refund amount in cents and the related order summary (id, total in cents, status). Read-only. History covers about 180 days. No pagination: use `truncated` and narrow the range.",
  inputSchema: z.object({
    from,
    to,
    status: z.enum(["pending", "processing", "completed"]).optional(),
    decision: z.enum(["approved", "rejected", "needs_info"]).optional(),
    limit,
  }),
  execute: async (input) => {
    "use step";
    try {
      const { data, meta } = await getBackOfficeReturns(input);
      return {
        count: data.length,
        returns: data.map((r) => ({
          id: r.id,
          orderId: r.orderId,
          status: r.status,
          decision: r.decision,
          refundAmount: r.refundAmount,
          reason: r.reason,
          items: r.items,
          notes: r.notes,
          order: r.order ? { id: r.order.id, total: r.order.total, status: r.order.status } : null,
          createdAt: r.createdAt,
          processedAt: r.processedAt,
        })),
        range: { from: meta.from, to: meta.to },
        limit: input.limit ?? DEFAULT_LIMIT,
        truncated: data.length >= (input.limit ?? DEFAULT_LIMIT),
      };
    } catch (err) {
      return { count: 0, returns: [], error: adminError(err) };
    }
  },
});

export const getInventoryStock = tool({
  description:
    "Read current inventory levels. Filter to low stock (1-5 units), in/out of stock, or specific product ids. Read-only.",
  inputSchema: z.object({
    productIds: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    lowStock: z.boolean().optional().describe("true = only products with 1-5 units."),
    inStock: z.boolean().optional().describe("false = only out-of-stock products."),
    page: z.number().int().min(1).max(1000).optional().describe("1-based page. When pagination.hasNextPage is true, call again with page + 1 to read the rest."),
    limit: z.number().int().min(1).max(200).optional().describe("Rows per page, 1-200 (default 50)."),
  }),
  execute: async (input) => {
    "use step";
    try {
      const { data, meta } = await getBackOfficeStock(input);
      return {
        count: data.length,
        items: data.map((e) => ({
          productId: e.productId,
          name: e.product.name,
          category: e.product.category,
          stock: e.stock,
          inStock: e.inStock,
          lowStock: e.lowStock,
          updatedAt: e.updatedAt,
        })),
        pagination: {
          page: meta.pagination.page,
          limit: meta.pagination.limit,
          totalPages: meta.pagination.totalPages,
          total: meta.pagination.total,
          hasNextPage: meta.pagination.hasNextPage,
          hasPreviousPage: meta.pagination.hasPreviousPage,
        },
      };
    } catch (err) {
      return { count: 0, items: [], error: adminError(err) };
    }
  },
});

export const getSalesAnalytics = tool({
  description:
    "Per-product sales (units, orders, revenue in cents) and totals for a date range. Optionally restricted to one product. Read-only.",
  inputSchema: z.object({
    from,
    to,
    productId: z.string().trim().min(1).max(100).optional(),
  }),
  execute: async (input) => {
    "use step";
    try {
      const { data, meta } = await getBackOfficeSales(input);
      return {
        count: data.length,
        rows: data.map((r) => ({
          productId: r.productId,
          name: r.product.name,
          category: r.product.category,
          unitsSold: r.unitsSold,
          ordersCount: r.ordersCount,
          revenue: r.revenue,
          currency: r.currency,
        })),
        totals: meta.totals,
        currency: meta.currency,
        range: { from: meta.from, to: meta.to, days: meta.days },
      };
    } catch (err) {
      return { count: 0, rows: [], error: adminError(err) };
    }
  },
});

// Catalog tools are reused read-only from the storefront module to map a
// category like "hoodies" to product ids before joining with sales/returns.
// Runs ONLY in the Vercel Sandbox (never in the Next server) and never receives
// project secrets. Errors are caught inside the step so a failing command is
// not silently re-executed by workflow retries.
export const bash = tool({
  description:
    "Run a bash command in an isolated, persistent Vercel Sandbox (Linux, python3 stdlib available) to compute over data: return rates, trends, joins. Write fetched JSON to /tmp with a heredoc, then run python3. Limits: 30 s per command, 8000 characters of command, output truncated at 10000 characters per stream. The sandbox has no store credentials. Do not use it to read or store secrets.",
  inputSchema: z.object({
    command: z.string().min(1).max(MAX_COMMAND_CHARS).describe("The bash command to run."),
  }),
  execute: async ({ command }) => {
    "use step";
    return runInSandbox(command);
  },
});

export const saveMemory = tool({
  description:
    "Save ONE short note (preference or useful fact about how the admin works, e.g. 'prefers return rates as percentages') to the persistent memory file. Use only when the admin asks you to remember something. NEVER save passwords, keys, tokens, secrets or personal data of customers.",
  inputSchema: z.object({
    note: z.string().trim().min(3).max(MAX_MEMORY_ENTRY_CHARS).describe("One self-contained sentence."),
  }),
  execute: async ({ note }) => {
    "use step";
    return appendMemory(note);
  },
});

export const adminTools = {
  bash,
  saveMemory,
  getSupportTickets,
  getReturnsHistory,
  getInventoryStock,
  getSalesAnalytics,
  searchProducts,
  getAllCategories,
};

export type AdminAgentUIMessage = UIMessage<
  unknown,
  UIDataTypes,
  InferUITools<typeof adminTools>
>;
export type SupportTicketsInvocation = UIToolInvocation<typeof getSupportTickets>;
export type ReturnsHistoryInvocation = UIToolInvocation<typeof getReturnsHistory>;
export type InventoryStockInvocation = UIToolInvocation<typeof getInventoryStock>;
export type BashInvocation = UIToolInvocation<typeof bash>;
export type SalesAnalyticsInvocation = UIToolInvocation<typeof getSalesAnalytics>;
