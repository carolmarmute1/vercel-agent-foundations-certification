import { createAgentUIStreamResponse } from "ai";
import { shoppingAgent } from "@/lib/agent";

export const POST = async (req: Request) => {
  const { messages } = await req.json();
  return createAgentUIStreamResponse({
    agent: shoppingAgent,
    uiMessages: messages,
    onError: (error) => {
      console.error("[api/chat]", error);
      return "An error occurred.";
    },
  });
};
