import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow";
import { convertToModelMessages, type UIMessage } from "ai";
import { getWritable } from "workflow";
import { ADMIN_MODEL, backOfficeInstructions } from "@/lib/admin-config";
import { adminTools } from "@/lib/admin-tools";

export async function adminChatFlow(messages: UIMessage[]) {
  "use workflow";

  const modelMessages = await convertToModelMessages(messages);

  const agent = new WorkflowAgent({
    model: ADMIN_MODEL,
    instructions: backOfficeInstructions,
    tools: adminTools,
  });

  await agent.stream({
    messages: modelMessages,
    writable: getWritable<ModelCallStreamPart>(),
  });
}
