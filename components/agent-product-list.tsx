"use client";

import Image from "next/image";
import Link from "next/link";
import type { SearchProductsToolInvocation } from "@/lib/agent";
import { formatPrice } from "@/lib/format";

export function AgentProductList({
  invocation,
  showEmpty = true,
}: {
  invocation: SearchProductsToolInvocation;
  /** False when another search in the same message already has results, or this isn't the last search. */
  showEmpty?: boolean;
}) {
  if (invocation.state === "input-streaming" || invocation.state === "input-available") {
    return (
      <div role="status" aria-live="polite" className="w-full">
        <p className="mb-2 text-sm text-muted-foreground">Procurando...</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="animate-pulse overflow-hidden rounded-lg border border-border bg-card"
            >
              <div className="aspect-square bg-secondary" />
              <div className="space-y-2 p-3">
                <div className="h-3 w-3/4 rounded bg-secondary" />
                <div className="h-3 w-1/3 rounded bg-secondary" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (invocation.state === "output-error") {
    return <ToolError message="Não consegui buscar os produtos agora. Tente novamente em instantes." />;
  }

  if (invocation.state !== "output-available") return null;

  const output = invocation.output;
  if (output.error) {
    return (
      <ToolError
        message={
          output.validCategories
            ? "Essa categoria não existe na loja. Tente uma das categorias disponíveis."
            : "Não consegui buscar os produtos agora. Tente novamente em instantes."
        }
      />
    );
  }

  if (output.count === 0) {
    if (!showEmpty) return null;
    return (
      <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
        Nenhum produto encontrado para essa busca.
      </p>
    );
  }

  return (
    <ul className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3">
      {output.products.map((p) => (
        <li key={p.id}>
          <Link
            href={`/products/${p.slug}`}
            className="group block h-full overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-foreground/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <div className="relative aspect-square overflow-hidden bg-secondary">
              {p.image && (
                <Image
                  src={p.image}
                  alt=""
                  fill
                  sizes="(min-width: 640px) 160px, 45vw"
                  className="object-cover transition-transform duration-300 group-hover:scale-105"
                />
              )}
            </div>
            <div className="p-3">
              <h3 className="text-sm font-medium text-foreground">{p.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {formatPrice(p.price, p.currency)}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ToolError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-300"
    >
      {message}
    </div>
  );
}
