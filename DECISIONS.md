# Decisions

Each section gives the decision, the reason, and what was rejected.

## 1. Tools (shopping agent)

- **Decision:** Four tools (`getAllCategories`, `searchProducts`, `getProductDetails`, `returnOrder`) validated with Zod, and categories read from the API.
- **Why:** `searchProducts` checks `category` against the live `/categories` list, so the agent follows catalog changes, and an invalid slug returns `validCategories` so the model can correct itself. Inputs use `.describe()`, trimmed strings and length limits, so bad input is rejected before it reaches the API.
- **Errors never look like success.** On failure a tool returns an empty result plus an explicit `error`. `getProductDetails` separates `found: false` (404) from an API failure, and reports stock as `{ unknown: true, error }` if only the stock call fails. The instructions tell the agent to relay this.
- **Options.** The API has no size or variant field, so `options` returns product tags only; the agent must not invent sizes.
- **`sort` on `searchProducts`.** The API cannot sort, and cutting to 10 before sorting would give a wrong "cheapest". With `sort`, the tool fetches all matches (pages of 100, up to 10 pages), sorts by price on the server, then returns 10.
- **Agent behavior.** After any tool the agent writes one short sentence, cites product and price for "cheapest/most expensive", and does not repeat what the UI shows or offer actions that do not exist (checkout, add to cart). For returns it says only that the return was started and is being processed; it promises no emails, updates or refund timing, because the flow does not guarantee them.
- **Rejected:** a hardcoded category list (goes stale); sorting in the model (unreliable over many rows).

## 2. Generative UI

- **Decision:** One component per tool, typed through `ShoppingAgentUIMessage` and `UIToolInvocation`. `searchProducts` renders a product grid, `getProductDetails` a product card with gallery, stock and tags, `returnOrder` a status card. `getAllCategories` renders nothing because it is a lookup for the model.
- **Why:** Cards are faster to scan than text and keep the model's reply short.
- **States.** Every component handles loading, tool failure (friendly message, no technical detail), empty results, product not found (shown as info) and unknown stock (never assumed available). When one reply makes several searches, the empty notice shows only for the last search and only if no other search in that message had results.
- **Chat survives resizing.** The `Chat` instance and the input text live in `AgentChatProvider`, above the Sidebar. Crossing the 768px breakpoint swaps the desktop panel for a mobile sheet, which unmounts the chat; keeping state above it stops the conversation from resetting. The instance is created in one function (`createShoppingChat`), so a transport change touches one place.
- **Rejected:** keeping state inside `AgentChat` (lost on resize); rewriting the Sidebar component.

## 3. Return workflow

- **Decision:** `returnFlow` is a workflow of four separate steps: get order, notify "return in process", pre-authorize refund, create return. `returnOrder` only calls `start(returnFlow, [orderId, reason])` and returns `{ started, runId, orderId }` at once.
- **Why:** Each step is retried and cached independently. If `createReturnStep` fails, only it reruns; finished steps replay from the event log, so the customer does not get a second notification or a second pre-authorization.
- **Retries.** Network errors, 5xx, 408 and 429 are retried (default 3). Other 4xx (unknown order, bad input) become `FatalError` and are not retried.
- **Rejected:** doing the whole return inside the tool (blocks the chat, repeats side effects on retry); retrying 4xx errors.

## 4. Durable chat

- **Decision:** The chat route starts `chatFlow`, a workflow that runs a `WorkflowAgent` and writes model output to the run stream. Model and instructions are shared with the type-only `shoppingAgent` through `lib/shopping-config.ts`.
- **Why:** Each model call becomes a durable step with retries, and the response survives a dropped connection. Every tool `execute` starts with `"use step"`, so API calls are retried and logged, and `returnOrder`'s `start()` side effect does not run again on a workflow replay.
- **Transport.** `WorkflowChatTransport` reads the `x-workflow-run-id` header and understands the reset chunk sent when a step repeats. The route converts the stream with `createModelCallToUIChunkTransform`.
- **Failures are never silent.** If a run fails, the stream just closes with no error part. After the stream ends, `failureNotice` checks the run result; only if the run really failed does it send a generic error chunk and log the detail on the server. If the run is still in progress after 5 seconds it closes normally and logs a warning. The shop route also validates the body: valid JSON, `messages` an array of 1 to 100 items, 1 MB maximum, generic 400 or 413.
- **Rejected:** a plain `ToolLoopAgent` in the route (a dropped request loses the run); sending the raw error to the client.

## 5. Reconnection after refresh

- **Decision:** On send, the transport stores the run id (`active-workflow-run-id`) and the history (`shopping-chat-messages`) in `localStorage`. On mount the provider restores messages and, if a run id exists, calls `chat.resumeStream()`. The transport requests `GET /api/chat/{runId}/stream?startIndex=N`. The route validates the id and `startIndex` (400, or 404 with no internal detail), replays the run from the start, and skips the `N` chunks the client already has. `onChatEnd` clears the key.
- **Why `localStorage`.** The run id must survive a refresh and be readable inside the transport (outside React) without a session backend. Every access is wrapped in `try/catch`; if storage fails, the chat still works but cannot resume.
- **No duplication.** While a reply is streaming only the history up to the user message is saved, not the partial assistant message. The resume replays the whole reply from chunk 0, so text and tool calls appear once. The restore runs once per provider, which guards against StrictMode and the desktop/mobile swap.
- **Limitations.** History is per browser, with no cleanup or expiry. If the run is gone the key is dropped and the in-progress reply is lost. A very long conversation can exceed the storage quota (writes fail silently). Resume across several open tabs is not handled.
- **Rejected:** server-side session storage (more infrastructure for this scope); polling instead of stream replay.

## 6. Admin agent

- **Decision:** A separate agent at `/admin` with server-side auth, read-only data tools and its own durable workflow (`adminChatFlow`).
- **Auth.** The password comes only from `ADMIN_PASSWORD`, never from code, a `NEXT_PUBLIC_` variable or a tool result; without it, login fails closed. The `admin_session` cookie is `httpOnly`, `SameSite=Strict`, `Secure` in production, `path=/` (it must cover `/api/admin/*`), and holds a signed token with an 8 hour expiry (`<exp>.<hmac>`), not the password. The password is compared by SHA-256 hash in constant time. `proxy.ts` protects `/admin/*` (redirect) and `/api/admin/*` (401 JSON), and each route checks again.
- **Login limits.** 5 failures per IP per 15 minutes, in memory, with one generic message for a wrong password, a lockout or missing configuration. On serverless the counter is per instance and resets on cold start: it slows brute force, it does not stop it.
- **Tools.** Tickets, returns, inventory, sales, plus the catalog tools reused from the shop. They only read, use Zod and `"use step"`, and return generic errors with an empty result, never invented success. Customer email in tickets is omitted on purpose, as is the ticket message preview.
- **Isolation.** The shop agent never imports admin tools. Each stream route serves only its own agent's runs, so a run id from one cannot be used on the other.
- **UI.** Tables and cards with loading, empty and error states, a caption and column scope on every table, focusable scroll areas, and status shown as text as well as color. Conversation and reconnection follow the shop pattern with separate `admin-*` storage keys. Because that storage holds back-office data, it is cleared on sign-out.
- **Limitations.** One user with a shared password, no audit log, no CSRF protection beyond `SameSite=Strict`.
- **Rejected:** a hardcoded password (it is public in the course material); storing the password in the cookie; Basic auth.

## 7. Sandbox and memory

- **Why a sandbox.** Return rates, trends and joins between sales and returns were being estimated by the model. The `bash` tool runs bash and python3 in a Vercel Sandbox (an isolated microVM), never on the Next.js server. It exists only in `lib/admin-tools.ts` and `adminChatFlow`; the shop agent does not import `lib/sandbox.ts`.
- **Persistence.** One named, persistent sandbox (`admin-agent-sandbox`). When it stops the SDK snapshots it, and the next `Sandbox.get` resumes from the snapshot. There is a single admin, so the sandbox is shared by all admin sessions rather than one per session. Snapshots expire after 7 days, which also erases the memory if the sandbox is unused that long.
- **No secrets in the sandbox.** No `env` is passed on create or run. The SDK authenticates with OIDC. The sandbox keeps the SDK's default internet access; the network is not restricted.
- **Limits.** Command at most 8,000 characters (Zod); 30 second timeout per command; stdout and stderr each truncated at 10,000 characters, with `truncated: true` shown in the UI and the result. Sandbox errors are caught inside the step (so a non-idempotent command is not retried), logged as `[admin-sandbox]`, and the client gets a generic message.
- **Memory.** `memories.md` in the sandbox is read at the start of every run by `readMemories` (a durable step, last 8,000 characters) and added to the instructions. If it fails, the chat continues without memory. `saveMemory` appends one sentence of at most 300 characters (`- YYYY-MM-DD: text`), only when the admin asks to remember something; the file is capped at 20,000 characters.
- **What memory holds:** the admin's preferences and useful facts about the work. **What it does not hold:** passwords, keys, tokens, secrets or customer personal data. Two layers enforce this: the agent instructions, and a server-side filter in `saveMemory` that refuses secret-like words, key prefixes, long opaque strings, emails and phone numbers.
- **Agent scope.** Still focused on back-office, but `bash` may be used for any calculation, analysis of tool data, listing sandbox files, and reading or editing `memories.md`, without refusing because it is not store data. It still declines general chat and code for other purposes. New notes should use `saveMemory`; editing or deleting through `bash` happens only when the admin asks, and that path bypasses the server filter (only the instruction applies).
- **Limitations.** The filter is heuristic: it can refuse legitimate text and does not catch everything. `bash` can edit `memories.md` directly. Memory text enters the prompt, a low risk because only the admin writes it. There is no delete tool. `saveMemory` is read-modify-write with no lock. The shared sandbox is visible to every admin session.
- **On Vercel.** Needs Sandbox available for the team; `VERCEL_OIDC_TOKEN` is injected automatically.
- **Rejected:** running commands on the server; one sandbox per session (more cost, no benefit with one admin); helper scripts (the guide does not require them, the agent writes the python it needs).

## 8. Admin tools audit

- **Decision:** Align each admin tool with the store API's filters and metadata, checked against `lib/api.ts` and the OpenAPI spec.
- **Already exposed:** tickets (from, to, status, priority, category, assignee, limit), returns (from, to, status, decision, limit), stock (productIds, lowStock, inStock, page, limit), sales (from, to, productId).
- **Gaps fixed:** tickets and returns were capped at 100 rows (API allows 500) and stock at 100 (API allows 200); returns lacked the related `order {id, total, status}` and `notes`; tickets lacked `lastMessageAt`; stock pagination lacked `limit`, `hasNextPage` and `hasPreviousPage`; tickets and returns gave no signal when truncated.
- **Truncation.** Tickets and returns have no pages in the API, so they return `limit` and `truncated` (result size at or above the limit). The agent is told to say the list may be incomplete and to narrow the range or raise the limit. Stock is paginated, and the agent is told to fetch `page + 1` before concluding anything about all products. Sales have no pagination; `totals`, `range`, `days` and `currency` are returned.
- **Types.** `Return.status` and `decision` did not match the spec; they are now `pending|processing|completed` and `approved|rejected|needs_info`.
- **Limitation.** `truncated` is a heuristic: a result of exactly the limit raises it even if nothing is missing.
- **Rejected:** returning customer email or message previews (personal data); fetching everything in one call (large model context).

## 9. Accessibility

- **Dark theme.** Not reachable: no `ThemeProvider` is mounted, there is no toggle, `<html>` has no `dark` class, and the variant is class-based, not `prefers-color-scheme`. Dark tokens were not changed; chat error text has `dark:text-red-300` in case the theme is enabled later.
- **Contrast (calculated, WCAG).** `muted-foreground` on `secondary` was 4.34:1; the light token moved from `oklch(0.556)` to `oklch(0.52)`, 5.05:1 (a global change, slightly darker gray). `text-destructive` on `bg-destructive/10` was 4.39:1; chat and admin table components now use `text-red-800`, 7.65:1.
- **Duplicate alt.** The product image inside the product link in `agent-product-list` has `alt=""`, because the link already has the product name. The main product-card image is not inside a link and keeps a descriptive alt.
- **Headings.** Both chats have a visually hidden `h2` before the `h3`s. `/admin` and the login have `main` and a hidden `h1`. Admin tables use a `caption` and `scope="col"`.
- **Controls.** Icon buttons (robot, dismiss error, send, sign out) have accessible names; the robot icon is `aria-hidden` and the robot button has a visible focus ring. Touch targets are at least 44px below 768px. The message list is `role="log"`, errors are `role="alert"`, loading is `role="status"`. Scrollable table and output areas are keyboard-focusable. Everything works with the keyboard, in DOM order.
- **Language.** The admin chat declares `lang="pt-BR"`; `<html>` stays `lang="en"` and the shop chat answers in the visitor's language, so `lang` is not forced there.
- **Not validated.** No screen reader, real keyboard or mobile device test, and no axe or Lighthouse run. Contrast values are computed, not measured in a browser.
- **Rejected:** changing dark theme tokens that nobody can see; replacing `text-destructive` globally (it also styles buttons).
