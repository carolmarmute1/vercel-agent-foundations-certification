import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import { createUIMessageStreamResponse } from "ai";
import { getRun } from "workflow/api";

const RUN_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

const json = (status: number, error: string) =>
  Response.json({ error }, { status });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!RUN_ID_PATTERN.test(id)) return json(400, "Invalid run id.");

  const startIndexParam = new URL(request.url).searchParams.get("startIndex");
  let uiStartIndex = 0;
  if (startIndexParam !== null) {
    if (!/^\d{1,9}$/.test(startIndexParam)) {
      return json(400, "Invalid startIndex.");
    }
    uiStartIndex = parseInt(startIndexParam, 10);
  }

  try {
    const run = getRun(id);
    if (!(await run.exists)) return json(404, "Run not found.");
    // Admin runs must never be readable through the public shop route.
    if ((await run.workflowName).includes("adminChatFlow")) {
      return json(404, "Run not found.");
    }

    // Replay the source from the beginning; `uiStartIndex` tells the
    // transform how many UI chunks the client already has.
    const stream = run
      .getReadable({ startIndex: 0 })
      .pipeThrough(
        createModelCallToUIChunkTransform({
          uiStartIndex,
          onError: (error) => {
            console.error("[api/chat/stream]", error);
            return "An error occurred.";
          },
        }),
      );

    return createUIMessageStreamResponse({
      stream,
      headers: { "x-workflow-run-id": id },
    });
  } catch (error) {
    console.error("[api/chat/stream]", error);
    return json(500, "Could not resume the chat.");
  }
}
