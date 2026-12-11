import { tool } from "ai";
import { z } from "zod";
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
    "Search the catalog by free-text query and/or category slug. Returns up to 10 products. Use getAllCategories first to get valid category slugs.",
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
  }),
  execute: async ({ query, category: requested }) => {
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
      const products = await getProducts({
        limit: 10,
        search: query || undefined,
        category: category || undefined,
      });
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
