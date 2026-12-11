import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import { createUIMessageStreamResponse, type UIMessage } from "ai";
import { start } from "workflow/api";
import { isAdminRequest } from "@/lib/admin-auth";
import { adminChatFlow } from "@/lib/workflows/admin-chat-flow";

const MAX_MESSAGES = 100;
const MAX_BODY_BYTES = 1_000_000;

export const POST = async (req: Request) => {
  // Defense in depth: proxy.ts already checks, the route checks again.
  if (!(await isAdminRequest(req))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return Response.json({ error: "Request too large." }, { status: 413 });
  }

  let messages: UIMessage[];
  try {
    const body = JSON.parse(raw);
    if (
      !Array.isArray(body?.messages) ||
      body.messages.length === 0 ||
      body.messages.length > MAX_MESSAGES
    ) {
      throw new Error("invalid");
    }
    messages = body.messages;
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  try {
    const run = await start(adminChatFlow, [messages]);
    return createUIMessageStreamResponse({
      stream: run.readable.pipeThrough(
        createModelCallToUIChunkTransform({
          onError: (error) => {
            console.error("[api/admin/chat]", error);
            return "An error occurred.";
          },
        }),
      ),
      headers: { "x-workflow-run-id": run.runId },
    });
  } catch (error) {
    console.error("[api/admin/chat]", error);
    return Response.json({ error: "Could not start the chat." }, { status: 500 });
  }
};
