"use client";

/**
 * Welcome! This is the chat panel you will edit for the workshop!
 *
 * During the workshop you'll connect it to a real agent: swap the
 * local `useState` for `useChat` from the AI SDK, point the form
 * at `sendMessage`, and render each message's `parts` inside
 * `<ConversationContent>`.
 *
 * Workshop docs: https://ship-sf-agent-foundations-docs.vercel.app/docs/chat-agent
 */
import { useChat } from "@ai-sdk/react";
import { X } from "lucide-react";
import { useAgentChat } from "@/components/agent-chat-provider";
import { AgentProductCard } from "@/components/agent-product-card";
import { AgentReturnStatus } from "@/components/agent-return-status";
import { AgentProductList } from "@/components/agent-product-list";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";

export function AgentChat() {
  const { chat, input, setInput } = useAgentChat();
  const { messages, sendMessage, status, error, clearError } = useChat({ chat });

  const handleSubmit = (message: PromptInputMessage) => {
    const text = message.text.trim();
    if (!text) return;
    sendMessage({ text });
    setInput("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <h2 className="sr-only">Assistente de compras</h2>
      <Conversation className="flex-1">
        <ConversationContent>
          {messages.map((message) => {
            const searches = message.parts.filter(
              (p) => p.type === "tool-searchProducts",
            );
            const lastSearch = searches[searches.length - 1];
            const anySearchHasResults = searches.some(
              (p) =>
                p.type === "tool-searchProducts" &&
                p.state === "output-available" &&
                !p.output.error &&
                p.output.count > 0,
            );
            return (
            <Message key={message.id} from={message.role}>
              <MessageContent>
                {message.parts.map((part, i) => {
                  const key = `${message.id}-${i}`;
                  switch (part.type) {
                    case "text":
                      return <MessageResponse key={key}>{part.text}</MessageResponse>;
                    case "tool-searchProducts":
                      return <AgentProductList
                          key={key}
                          invocation={part}
                          showEmpty={part === lastSearch && !anySearchHasResults}
                        />;
                    case "tool-getProductDetails":
                      return <AgentProductCard key={key} invocation={part} />;
                    case "tool-returnOrder":
                      return <AgentReturnStatus key={key} invocation={part} />;
                    case "tool-getAllCategories":
                      return null;
                    default:
                      return null;
                  }
                })}
              </MessageContent>
            </Message>
            );
          })}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="border-t p-3">
        {error ? (
          <div
            role="alert"
            className="mb-3 flex items-start justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-300"
          >
            <span>
              Desculpe, algo deu errado e não consegui responder agora. Tente
              novamente em instantes.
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
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder="Ask the agent"
              aria-label="Mensagem para o assistente"
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools />
            <PromptInputSubmit
              className="max-md:size-11"
              status={status}
              disabled={!input.trim()}
              aria-label={
                status === "streaming" || status === "submitted"
                  ? "Aguardando resposta"
                  : "Enviar mensagem"
              }
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
