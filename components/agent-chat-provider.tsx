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
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { ShoppingAgentUIMessage } from "@/lib/agent";

const RUN_ID_KEY = "active-workflow-run-id";
const MESSAGES_KEY = "shopping-chat-messages";

// localStorage can throw (private mode, quota, SSR): never let it break the chat.
function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function storageSet(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
}
function storageRemove(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {}
}
function saveMessages(messages: ShoppingAgentUIMessage[]) {
  storageSet(MESSAGES_KEY, JSON.stringify(messages));
}
function loadMessages(): ShoppingAgentUIMessage[] {
  try {
    const parsed = JSON.parse(storageGet(MESSAGES_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function createShoppingChat() {
  const chat: Chat<ShoppingAgentUIMessage> = new Chat<ShoppingAgentUIMessage>({
    transport: new WorkflowChatTransport<ShoppingAgentUIMessage>({
      api: "/api/chat",
      onChatSendMessage: (response, options) => {
        const runId = response.headers.get("x-workflow-run-id");
        if (runId) storageSet(RUN_ID_KEY, runId);
        // History up to the new user message, WITHOUT a partial assistant
        // reply: a resumed run replays the whole reply from the start.
        saveMessages(options.messages);
      },
      onChatEnd: () => storageRemove(RUN_ID_KEY),
      prepareReconnectToStreamRequest: ({ api: _api, ...rest }) => {
        const runId = storageGet(RUN_ID_KEY);
        if (!runId) throw new Error("No active workflow run ID found");
        return { ...rest, api: `/api/chat/${encodeURIComponent(runId)}/stream` };
      },
    }),
    onFinish: () => saveMessages(chat.messages),
    onError: (err) => console.error("[agent-chat]", err.message),
  });
  return chat;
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

  // After a refresh: restore saved messages, then resume the active run (if
  // any). Done once per provider (guarded for StrictMode); state is applied
  // after mount so SSR and first client render match.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = loadMessages();
    if (saved.length > 0) chat.messages = saved;
    if (storageGet(RUN_ID_KEY)) {
      void chat.resumeStream().then(() => {
        if (chat.error) {
          // Run gone or unreachable: drop the stale pointer and the noisy error.
          storageRemove(RUN_ID_KEY);
          chat.clearError();
        }
      });
    }
  }, [chat]);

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
