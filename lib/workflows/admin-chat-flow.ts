import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow";
import { convertToModelMessages, type UIMessage } from "ai";
import { getWritable } from "workflow";
import { ADMIN_MODEL, backOfficeInstructions } from "@/lib/admin-config";
import { adminTools } from "@/lib/admin-tools";
import { readMemories } from "@/lib/sandbox";

export async function adminChatFlow(messages: UIMessage[]) {
  "use workflow";

  const modelMessages = await convertToModelMessages(messages);

  // Read at the start of every admin run (durable step) and folded into the prompt.
  // Memory is optional: if the sandbox/step fails, continue without it.
  let memories: string | null = null;
  try {
    memories = await readMemories();
  } catch (error) {
    console.error("[admin-chat-flow] readMemories failed; continuing without memory", error);
  }

  const agent = new WorkflowAgent({
    model: ADMIN_MODEL,
    instructions: [
      backOfficeInstructions,
      "",
      memories ? `## Current memories\n\n${memories}` : "## Current memories\n\nNo memories yet.",
    ].join("\n"),
    tools: adminTools,
  });

  await agent.stream({
    messages: modelMessages,
    writable: getWritable<ModelCallStreamPart>(),
  });
}
