"use client";

/**
 * Admin chat state, same pattern as the storefront provider but with its own
 * localStorage keys and endpoints (/api/admin/chat). Messages contain
 * back-office data, so they are wiped on sign-out (see clearAdminChatStorage).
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
import type { AdminAgentUIMessage } from "@/lib/admin-tools";

const RUN_ID_KEY = "admin-active-workflow-run-id";
const MESSAGES_KEY = "admin-chat-messages";

// localStorage can throw (private mode, quota): never let it break the chat.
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

export function clearAdminChatStorage() {
  storageRemove(RUN_ID_KEY);
  storageRemove(MESSAGES_KEY);
}

function saveMessages(messages: AdminAgentUIMessage[]) {
  storageSet(MESSAGES_KEY, JSON.stringify(messages));
}
function loadMessages(): AdminAgentUIMessage[] {
  try {
    const parsed = JSON.parse(storageGet(MESSAGES_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function createAdminChat() {
  const chat: Chat<AdminAgentUIMessage> = new Chat<AdminAgentUIMessage>({
    transport: new WorkflowChatTransport<AdminAgentUIMessage>({
      api: "/api/admin/chat",
      onChatSendMessage: (response, options) => {
        const runId = response.headers.get("x-workflow-run-id");
        if (runId) storageSet(RUN_ID_KEY, runId);
        // History without a partial assistant reply: a resumed run replays
        // the whole reply from the start, so nothing is duplicated.
        saveMessages(options.messages);
      },
      onChatEnd: () => storageRemove(RUN_ID_KEY),
      prepareReconnectToStreamRequest: ({ api: _api, ...rest }) => {
        const runId = storageGet(RUN_ID_KEY);
        if (!runId) throw new Error("No active workflow run ID found");
        return {
          ...rest,
          api: `/api/admin/chat/${encodeURIComponent(runId)}/stream`,
        };
      },
    }),
    onFinish: () => saveMessages(chat.messages),
    onError: (err) => console.error("[admin-chat]", err.message),
  });
  return chat;
}

interface AdminChatContextValue {
  chat: Chat<AdminAgentUIMessage>;
  input: string;
  setInput: Dispatch<SetStateAction<string>>;
}

const AdminChatContext = createContext<AdminChatContextValue | null>(null);

export function AdminChatProvider({ children }: { children: React.ReactNode }) {
  const [chat] = useState(createAdminChat);
  const [input, setInput] = useState("");

  // After a refresh: restore saved messages, then resume the active run (if
  // any). Once per provider (StrictMode-safe); applied after mount so the
  // server HTML and first client render match.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = loadMessages();
    if (saved.length > 0) chat.messages = saved;
    if (storageGet(RUN_ID_KEY)) {
      void chat.resumeStream().then(() => {
        if (chat.error) {
          storageRemove(RUN_ID_KEY);
          chat.clearError();
        }
      });
    }
  }, [chat]);

  return (
    <AdminChatContext.Provider value={{ chat, input, setInput }}>
      {children}
    </AdminChatContext.Provider>
  );
}

export function useAdminChat() {
  const ctx = useContext(AdminChatContext);
  if (!ctx) throw new Error("useAdminChat must be used inside <AdminChatProvider>");
  return ctx;
}
