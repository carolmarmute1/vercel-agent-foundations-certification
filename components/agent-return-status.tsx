"use client";

import type { ReturnOrderToolInvocation } from "@/lib/agent";

export function AgentReturnStatus({
  invocation,
}: {
  invocation: ReturnOrderToolInvocation;
}) {
  if (invocation.state === "input-streaming" || invocation.state === "input-available") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-md border border-border bg-secondary px-3 py-2 text-sm text-muted-foreground"
      >
        Iniciando a devolução...
      </div>
    );
  }

  if (invocation.state === "output-error") {
    return <ReturnError />;
  }

  if (invocation.state !== "output-available") return null;

  const output = invocation.output;
  if (!output.started) return <ReturnError />;

  return (
    <div
      role="status"
      className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground"
    >
      Devolução do pedido <span className="font-medium">{output.orderId}</span>{" "}
      iniciada. Ela será processada em segundo plano.
    </div>
  );
}

function ReturnError() {
  return (
    <div
      role="alert"
      className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-300"
    >
      Não consegui iniciar a devolução agora. Tente novamente mais tarde.
    </div>
  );
}
