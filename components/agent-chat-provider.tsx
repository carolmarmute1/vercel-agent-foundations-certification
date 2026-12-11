"use client";

/**
 * Holds the shopping chat state above the Sidebar so it survives the
 * desktop panel <-> mobile Sheet swap (which unmounts AgentChat).
 *
 * `createShoppingChat` is the single place the Chat instance is built; swap
 * the transport (e.g. WorkflowChatTransport) or add stream resumption here.
 */
import { Chat } from "@ai-sdk/react";
import { WorkflowChatTransport } from "@ai-sdk/workflow/client";
import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { ShoppingAgentUIMessage } from "@/lib/agent";

function createShoppingChat() {
  return new Chat<ShoppingAgentUIMessage>({
    transport: new WorkflowChatTransport<ShoppingAgentUIMessage>({
      api: "/api/chat",
    }),
    onError: (err) => console.error("[agent-chat]", err.message),
  });
}

interface AgentChatContextValue {
  chat: Chat<ShoppingAgentUIMessage>;
  input: string;
  setInput: Dispatch<SetStateAction<string>>;
}

const AgentChatContext = createContext<AgentChatContextValue | null>(null);

export function AgentChatProvider({ children }: { children: React.ReactNode }) {
  const [chat] = useState(createShoppingChat);
  const [input, setInput] = useState("");

  return (
    <AgentChatContext.Provider value={{ chat, input, setInput }}>
      {children}
    </AgentChatContext.Provider>
  );
}

export function useAgentChat() {
  const ctx = useContext(AgentChatContext);
  if (!ctx) {
    throw new Error("useAgentChat must be used inside <AgentChatProvider>");
  }
  return ctx;
}
