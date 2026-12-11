import { tool } from "ai";
import { z } from "zod";
import { start } from "workflow/api";
import type { Product } from "@/lib/types";
import { returnFlow } from "@/lib/workflows/return-flow";
import {
  ApiRequestError,
  getCategories,
  getProductById,
  getProducts,
  getProductStock,
} from "@/lib/api";

function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) {
    return `Store API error (${err.status || "network"}): ${err.message}`;
  }
  return "Unexpected error while contacting the store API.";
}

export const getAllCategories = tool({
  description:
    "List the store's real product categories (slug, name, productCount). Call this before filtering by category.",
  inputSchema: z.object({}),
  execute: async () => {
    "use step";
    try {
      const categories = await getCategories();
      return {
        categories: categories.map((c) => ({
          slug: c.slug,
          name: c.name,
          productCount: c.productCount,
        })),
      };
    } catch (err) {
      return { categories: [], error: errorMessage(err) };
    }
  },
});

export const searchProducts = tool({
  description:
    "Search the catalog by free-text query and/or category slug. Returns up to 10 products. Use getAllCategories first to get valid category slugs. Use sort for cheapest/most expensive questions.",
  inputSchema: z.object({
    query: z
      .string()
      .trim()
      .max(100)
      .optional()
      .describe("Free-text search, e.g. 'hoodie'. Omit to browse."),
    category: z
      .string()
      .trim()
      .max(50)
      .optional()
      .describe("Category slug from getAllCategories. Omit for all categories."),
    sort: z
      .enum(["price_asc", "price_desc"])
      .optional()
      .describe(
        "Sort all matching products by price before taking the top 10: price_asc = cheapest first, price_desc = most expensive first. Omit for default order.",
      ),
  }),
  execute: async ({ query, category: requested, sort }) => {
    "use step";
    try {
      let category: string | undefined;
      if (requested) {
        const valid = await getCategories();
        const match = valid.find(
          (c) => c.slug.toLowerCase() === requested.toLowerCase(),
        );
        if (!match) {
          return {
            count: 0,
            products: [],
            error: `Invalid category "${requested}".`,
            validCategories: valid.map((c) => c.slug),
          };
        }
        category = match.slug;
      }
      const filter = {
        search: query || undefined,
        category: category || undefined,
      };
      let products: Product[];
      if (sort) {
        // Sort over ALL matches, then cut to 10 (the API has no sort param).
        const PAGE = 100;
        const MAX_PAGES = 10;
        const all: Product[] = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
          const batch = await getProducts({ ...filter, limit: PAGE, page });
          all.push(...batch);
          if (batch.length < PAGE) break;
        }
        all.sort((a, b) =>
          sort === "price_asc" ? a.price - b.price : b.price - a.price,
        );
        products = all.slice(0, 10);
      } else {
        products = await getProducts({ ...filter, limit: 10 });
      }
      return {
        count: products.length,
        products: products.map((p) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          image: p.images[0] ?? null,
          price: p.price,
          currency: p.currency,
          category: p.category,
          description: p.description,
        })),
      };
    } catch (err) {
      return { count: 0, products: [], error: errorMessage(err) };
    }
  },
});

export const getProductDetails = tool({
  description:
    "Get full details and live stock for one product by id or slug. Prices are integers in cents.",
  inputSchema: z.object({
    productId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe("Product id or slug, e.g. 'bottle_001'."),
  }),
  execute: async ({ productId }) => {
    "use step";
    let product;
    try {
      product = await getProductById(productId);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        return { found: false as const, productId };
      }
      return { found: false as const, productId, error: errorMessage(err) };
    }

    let stock:
      | { available: boolean; quantity: number; lowStock: boolean }
      | { unknown: true; error: string };
    try {
      const s = await getProductStock(product.id);
      stock = {
        available: s.inStock,
        quantity: s.stock,
        lowStock: s.lowStock,
      };
    } catch (err) {
      stock = { unknown: true, error: errorMessage(err) };
    }

    return {
      found: true as const,
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      price: product.price,
      currency: product.currency,
      category: product.category,
      images: product.images,
      // The API exposes no size/variant field; tags are the only options data.
      options: product.tags,
      stock,
    };
  },
});

export const returnOrder = tool({
  description:
    "Start a return for an order. Requires the order id and the customer's reason. The return is processed in the background; this only confirms it was started.",
  inputSchema: z.object({
    orderId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe("The order id the customer wants to return."),
    reason: z
      .string()
      .trim()
      .min(10)
      .max(500)
      .describe("Why the customer is returning the order (10-500 characters)."),
  }),
  execute: async ({ orderId, reason }) => {
    "use step";
    try {
      const run = await start(returnFlow, [orderId, reason]);
      return { started: true as const, runId: run.runId, orderId };
    } catch (err) {
      console.error("[returnOrder] could not start workflow", err);
      return {
        started: false as const,
        orderId,
        error: "Could not start the return right now. Please try again later.",
      };
    }
  },
});
