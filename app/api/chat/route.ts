import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import { createUIMessageStreamResponse, type UIMessage, type UIMessageChunk } from "ai";
import { start } from "workflow/api";
import { chatFlow } from "@/lib/workflows/chat-flow";

const MAX_MESSAGES = 100;
const MAX_BODY_BYTES = 1_000_000;

/**
 * If the workflow run fails (e.g. AI Gateway auth) the readable just closes
 * with no error part and the chat looks mute. After the stream ends, check the
 * run result and emit a generic error chunk when it failed. Details stay in
 * the server log only.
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
          console.warn("[api/chat] run still in progress after stream end; closing without error");
        }
      } catch (error) {
        console.error("[api/chat] run failed", error);
        controller.enqueue({ type: "error", errorText: "An error occurred." });
      } finally {
        clearTimeout(timer);
      }
    },
  });
}

export const POST = async (req: Request) => {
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

  const run = await start(chatFlow, [messages]);
  return createUIMessageStreamResponse({
    stream: run.readable.pipeThrough(
      createModelCallToUIChunkTransform({
        onError: (error) => {
          console.error("[api/chat]", error);
          return "An error occurred.";
        },
      }),
    ).pipeThrough(failureNotice(run)),
    headers: { "x-workflow-run-id": run.runId },
  });
};
