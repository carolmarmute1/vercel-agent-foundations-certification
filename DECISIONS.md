# Decisions

## Tools

- **Categories come from the API.** `getAllCategories` reads `/categories`, and `searchProducts` validates `category` against that live list instead of a hardcoded one. If the catalog changes, the agent follows it; an invalid slug returns `validCategories` so the model can self-correct.
- **Inputs validated with Zod.** Every tool uses `inputSchema` with `.describe()`, trimmed strings and length limits, so the model gets clear parameter docs and bad input is rejected before hitting the API.
- **Errors never look like success.** On API failure, tools return an empty result plus an explicit `error` field. `getProductDetails` distinguishes `found: false` (404) from an API failure (`error`), and reports stock as `{ unknown: true, error }` if only the stock call fails. The instructions tell the agent to relay this rather than guess.
- **Options.** The API has no size/variant field, so `options` returns the product `tags` only; the agent must not invent sizes.
- `returnOrder` is deliberately not implemented here; it arrives with the workflows step.
