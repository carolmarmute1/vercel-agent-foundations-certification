import {
  ToolLoopAgent,
  type InferAgentUIMessage,
  type UIToolInvocation,
} from "ai";
import {
  getAllCategories,
  getProductDetails,
  returnOrder,
  searchProducts,
} from "@/lib/tools";
import { SHOPPING_INSTRUCTIONS, SHOPPING_MODEL } from "@/lib/shopping-config";

export const shoppingAgent = new ToolLoopAgent({
  model: SHOPPING_MODEL,
  instructions: SHOPPING_INSTRUCTIONS,
  tools: { getAllCategories, searchProducts, getProductDetails, returnOrder },
});

export type ShoppingAgentUIMessage = InferAgentUIMessage<typeof shoppingAgent>;
export type SearchProductsToolInvocation = UIToolInvocation<
  typeof searchProducts
>;
export type ProductDetailsToolInvocation = UIToolInvocation<
  typeof getProductDetails
>;
export type ReturnOrderToolInvocation = UIToolInvocation<typeof returnOrder>;
