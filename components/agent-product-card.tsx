"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { ProductDetailsToolInvocation } from "@/lib/agent";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

export function AgentProductCard({
  invocation,
}: {
  invocation: ProductDetailsToolInvocation;
}) {
  if (invocation.state === "input-streaming" || invocation.state === "input-available") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full animate-pulse overflow-hidden rounded-lg border border-border bg-card sm:flex"
      >
        <span className="sr-only">Carregando detalhes do produto...</span>
        <div className="aspect-square bg-secondary sm:w-48 sm:shrink-0" />
        <div className="flex-1 space-y-3 p-4">
          <div className="h-4 w-1/2 rounded bg-secondary" />
          <div className="h-3 w-1/4 rounded bg-secondary" />
          <div className="h-3 w-full rounded bg-secondary" />
        </div>
      </div>
    );
  }

  if (invocation.state === "output-error") {
    return <CardMessage tone="error" text="Não consegui carregar os detalhes do produto agora. Tente novamente em instantes." />;
  }

  if (invocation.state !== "output-available") return null;

  const output = invocation.output;
  if (!output.found) {
    return output.error ? (
      <CardMessage tone="error" text="Não consegui carregar os detalhes do produto agora. Tente novamente em instantes." />
    ) : (
      <CardMessage tone="info" text="Não encontrei esse produto na loja." />
    );
  }

  return <ProductDetails product={output} />;
}

type FoundOutput = Extract<
  NonNullable<ProductDetailsToolInvocation["output"]>,
  { found: true }
>;

function ProductDetails({ product }: { product: FoundOutput }) {
  const [active, setActive] = useState(0);
  const image = product.images[active];

  return (
    <article className="w-full overflow-hidden rounded-lg border border-border bg-card sm:flex">
      <div className="sm:w-56 sm:shrink-0">
        <div className="relative aspect-square bg-secondary">
          {image && (
            <Image
              src={image}
              alt={`${product.name} - imagem ${active + 1} de ${product.images.length}`}
              fill
              sizes="(min-width: 640px) 224px, 90vw"
              className="object-cover"
            />
          )}
        </div>
        {product.images.length > 1 && (
          <ul className="flex gap-2 overflow-x-auto p-2" aria-label="Galeria de imagens">
            {product.images.map((src, i) => (
              <li key={src} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setActive(i)}
                  aria-label={`Ver imagem ${i + 1} de ${product.images.length}`}
                  aria-pressed={i === active}
                  className={cn(
                    "relative block size-12 overflow-hidden rounded border bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    i === active ? "border-foreground" : "border-border",
                  )}
                >
                  <Image src={src} alt="" fill sizes="48px" className="object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex-1 space-y-3 p-4">
        <div>
          <h3 className="text-base font-medium text-foreground">{product.name}</h3>
          <p className="mt-1 text-sm text-foreground">
            {formatPrice(product.price, product.currency)}
          </p>
        </div>
        <StockBadge stock={product.stock} />
        <p className="text-sm text-muted-foreground">{product.description}</p>
        {product.options.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Opções">
            {product.options.map((o) => (
              <li
                key={o}
                className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
              >
                {o}
              </li>
            ))}
          </ul>
        )}
        <Link
          href={`/products/${product.slug}`}
          className="inline-block text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Ver página do produto
        </Link>
      </div>
    </article>
  );
}

function StockBadge({ stock }: { stock: FoundOutput["stock"] }) {
  let label: string;
  let cls: string;
  if ("unknown" in stock) {
    label = "Estoque não verificado";
    cls = "bg-secondary text-muted-foreground";
  } else if (!stock.available) {
    label = "Indisponível";
    cls = "bg-destructive/10 text-red-800 dark:text-red-300";
  } else if (stock.lowStock) {
    label = "Pouco estoque";
    cls = "bg-amber-500/15 text-amber-700 dark:text-amber-400";
  } else {
    label = "Disponível";
    cls = "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";
  }
  return (
    <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-medium", cls)}>
      {label}
    </span>
  );
}

function CardMessage({ tone, text }: { tone: "error" | "info"; text: string }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-md border px-3 py-2 text-sm",
        tone === "error"
          ? "border-destructive/40 bg-destructive/10 text-red-800 dark:text-red-300"
          : "border-border bg-secondary text-muted-foreground",
      )}
    >
      {text}
    </div>
  );
}
