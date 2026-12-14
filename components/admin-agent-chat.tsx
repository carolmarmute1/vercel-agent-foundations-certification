"use client";

/**
 * Admin back-office chat. State lives in AdminChatProvider (durable chat +
 * reconnection after refresh); this component only renders it.
 */
import { useChat } from "@ai-sdk/react";
import { X } from "lucide-react";
import { AdminBashResult, AdminReturnsTable, AdminSalesCard, AdminStockTable, AdminTicketsTable } from "@/components/admin-tool-results";
import { useAdminChat } from "@/components/admin-chat-provider";
import { AgentProductList } from "@/components/agent-product-list";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";

const SUGGESTIONS = [
  "Quais produtos estão com estoque baixo?",
  "Quais foram os mais vendidos nos últimos 30 dias?",
  "Resuma a receita da última semana",
  "Há tickets urgentes abertos?",
  "Resuma as devoluções do último mês",
];

export function AdminAgentChat() {
  const { chat, input, setInput } = useAdminChat();
  const { messages, sendMessage, status, error, clearError } = useChat({ chat });
  const busy = status === "submitted" || status === "streaming";

  const send = (text: string) => {
    const value = text.trim();
    if (!value || busy) return;
    sendMessage({ text: value });
    setInput("");
  };

  const handleSubmit = (message: PromptInputMessage) => send(message.text);

  const sessionExpired = error?.message.includes("401");

  return (
    <div lang="pt-BR" className="flex h-full min-h-0 flex-col">
      <h2 className="sr-only">Assistente de back-office</h2>
      <Conversation className="flex-1">
        <ConversationContent>
          {messages.length === 0 && (
            <ConversationEmptyState
              title="Assistente de back-office"
              description="Pergunte sobre estoque, vendas, devoluções e tickets de suporte. Somente leitura."
            />
          )}
          {messages.map((message) => (
            <Message key={message.id} from={message.role}>
              <MessageContent>
                {message.parts.map((part, i) => {
                  const key = `${message.id}-${i}`;
                  switch (part.type) {
                    case "text":
                      return <MessageResponse key={key}>{part.text}</MessageResponse>;
                    case "tool-getSupportTickets":
                      return <AdminTicketsTable key={key} invocation={part} />;
                    case "tool-getReturnsHistory":
                      return <AdminReturnsTable key={key} invocation={part} />;
                    case "tool-getInventoryStock":
                      return <AdminStockTable key={key} invocation={part} />;
                    case "tool-getSalesAnalytics":
                      return <AdminSalesCard key={key} invocation={part} />;
                    case "tool-bash":
                      return <AdminBashResult key={key} invocation={part} />;
                    case "tool-searchProducts":
                      return <AgentProductList key={key} invocation={part} />;
                    default:
                      return null; // getAllCategories, saveMemory and others: no UI
                  }
                })}
              </MessageContent>
            </Message>
          ))}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="flex flex-col gap-3 border-t p-3">
        {error ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-300"
          >
            <span>
              {sessionExpired
                ? "Sua sessão expirou. Saia e entre novamente."
                : "Desculpe, algo deu errado e não consegui responder agora. Tente novamente em instantes."}
            </span>
            <button
              type="button"
              onClick={clearError}
              aria-label="Dispensar mensagem de erro"
              className="inline-flex shrink-0 items-center justify-center rounded p-0.5 hover:bg-destructive/20 focus-visible:outline-2 focus-visible:outline-offset-2 max-md:size-11"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <Suggestions aria-label="Sugestões de perguntas">
          {SUGGESTIONS.map((s) => (
            <Suggestion key={s} suggestion={s} onClick={send} disabled={busy} className="max-md:min-h-11" />
          ))}
        </Suggestions>
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder="Pergunte ao agente de back-office…"
              aria-label="Mensagem para o assistente de back-office"
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools />
            <PromptInputSubmit
              className="max-md:size-11"
              status={status}
              disabled={!input.trim()}
              aria-label={busy ? "Aguardando resposta" : "Enviar mensagem"}
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
