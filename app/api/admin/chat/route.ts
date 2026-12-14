import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import { createUIMessageStreamResponse, type UIMessage, type UIMessageChunk } from "ai";
import { start } from "workflow/api";
import { isAdminRequest } from "@/lib/admin-auth";
import { adminChatFlow } from "@/lib/workflows/admin-chat-flow";

const MAX_MESSAGES = 100;
const MAX_BODY_BYTES = 1_000_000;

/**
 * If the workflow run fails (e.g. AI Gateway auth, step error) the readable
 * just closes with no error part, and the chat looks mute. After the stream
 * ends, check the run result and emit an explicit error chunk when it failed.
 */
function failureNotice(run: { returnValue: Promise<unknown> }) {
  return new TransformStream<UIMessageChunk, UIMessageChunk>({
    async flush(controller) {
      const STILL_RUNNING = Symbol("still-running");
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const outcome = await Promise.race([
          run.returnValue,
          new Promise<typeof STILL_RUNNING>((resolve) => {
            timer = setTimeout(() => resolve(STILL_RUNNING), 5_000);
          }),
        ]);
        // Still running after the wait: not a failure. Close the stream normally.
        if (outcome === STILL_RUNNING) {
          console.warn("[api/admin/chat] run still in progress after stream end; closing without error");
        }
      } catch (error) {
        console.error("[api/admin/chat] run failed", error);
        controller.enqueue({
          type: "error",
          errorText: "O assistente não conseguiu responder. Verifique o log do servidor.",
        });
      } finally {
        clearTimeout(timer);
      }
    },
  });
}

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
      ).pipeThrough(failureNotice(run)),
      headers: { "x-workflow-run-id": run.runId },
    });
  } catch (error) {
    console.error("[api/admin/chat]", error);
    return Response.json({ error: "Could not start the chat." }, { status: 500 });
  }
};
