"use client";

import type { ReactNode } from "react";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  BashInvocation,
  InventoryStockInvocation,
  ReturnsHistoryInvocation,
  SalesAnalyticsInvocation,
  SupportTicketsInvocation,
} from "@/lib/admin-tools";

const ERROR_TEXT = "Não consegui carregar esses dados agora. Tente novamente em instantes.";

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });
function fmtDate(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : dateFmt.format(d);
}
const numFmt = new Intl.NumberFormat("pt-BR");

type Pending = { state: string };
const isPending = (i: Pending) => i.state === "input-streaming" || i.state === "input-available";

function Loading({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="w-full animate-pulse space-y-2 rounded-lg border border-border bg-card p-3">
      <p className="text-sm text-muted-foreground">{label}</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-4 rounded bg-secondary" />
      ))}
    </div>
  );
}

function ErrorBox() {
  return (
    <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-300">
      {ERROR_TEXT}
    </div>
  );
}

function EmptyBox({ text }: { text: string }) {
  return (
    <p role="status" className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
      {text}
    </p>
  );
}

function TableShell({ caption, children, note }: { caption: string; children: ReactNode; note?: string }) {
  return (
    <div className="w-full">
      {/* Focusable so keyboard users can scroll wide tables. */}
      <div
        tabIndex={0}
        role="region"
        aria-label={caption}
        className="overflow-x-auto rounded-lg border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

const th = "border-b border-border bg-secondary px-3 py-2 text-xs font-medium text-foreground";
const td = "border-b border-border px-3 py-2 align-top text-foreground last:border-b-0";

function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warn" | "bad" | "good" }) {
  return (
    <span
      className={cn(
        "inline-block rounded-full border px-2 py-0.5 text-xs font-medium",
        tone === "neutral" && "border-border text-foreground",
        tone === "warn" && "border-amber-600/50 bg-amber-500/15 text-amber-800 dark:text-amber-300",
        tone === "bad" && "border-red-700/50 bg-red-500/15 text-red-800 dark:text-red-300",
        tone === "good" && "border-emerald-700/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
      )}
    >
      {children}
    </span>
  );
}

export function AdminTicketsTable({ invocation }: { invocation: SupportTicketsInvocation }) {
  if (isPending(invocation)) return <Loading label="Buscando tickets..." />;
  if (invocation.state === "output-error") return <ErrorBox />;
  if (invocation.state !== "output-available") return null;
  const o = invocation.output;
  if (o.error) return <ErrorBox />;
  if (o.count === 0) return <EmptyBox text="Nenhum ticket encontrado nesse período." />;
  return (
    <TableShell caption="Tickets de suporte" note={`${o.count} ticket(s)${o.truncated ? ` — limite de ${o.limit} atingido; pode haver mais` : ""}`}>
      <thead>
        <tr>
          {["ID", "Assunto", "Status", "Prioridade", "Categoria", "Responsável", "Criado em"].map((h) => (
            <th key={h} scope="col" className={th}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {o.tickets.map((t) => (
          <tr key={t.id}>
            <td className={td}>{t.id}</td>
            <td className={td}>{t.subject}</td>
            <td className={td}><Pill>{t.status}</Pill></td>
            <td className={td}>
              <Pill tone={t.priority === "urgent" ? "bad" : t.priority === "high" ? "warn" : "neutral"}>{t.priority}</Pill>
            </td>
            <td className={td}>{t.category}</td>
            <td className={td}>{t.assignee ?? "—"}</td>
            <td className={td}>{fmtDate(t.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </TableShell>
  );
}

export function AdminReturnsTable({ invocation }: { invocation: ReturnsHistoryInvocation }) {
  if (isPending(invocation)) return <Loading label="Buscando devoluções..." />;
  if (invocation.state === "output-error") return <ErrorBox />;
  if (invocation.state !== "output-available") return null;
  const o = invocation.output;
  if (o.error) return <ErrorBox />;
  if (o.count === 0) return <EmptyBox text="Nenhuma devolução encontrada nesse período." />;
  return (
    <TableShell caption="Histórico de devoluções" note={`${o.count} devolução(ões)${o.truncated ? ` — limite de ${o.limit} atingido; pode haver mais` : ""}`}>
      <thead>
        <tr>
          {["ID", "Pedido", "Total do pedido", "Status", "Decisão", "Reembolso", "Motivo", "Criada em"].map((h) => (
            <th key={h} scope="col" className={th}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {o.returns.map((r) => (
          <tr key={r.id}>
            <td className={td}>{r.id}</td>
            <td className={td}>{r.orderId}</td>
            <td className={td}>{r.order ? formatPrice(r.order.total) : "—"}</td>
            <td className={td}><Pill>{r.status}</Pill></td>
            <td className={td}>
              {r.decision ? <Pill tone={r.decision === "approved" ? "good" : "bad"}>{r.decision}</Pill> : "—"}
            </td>
            <td className={td}>{r.refundAmount != null ? formatPrice(r.refundAmount) : "—"}</td>
            <td className={td}>{r.reason}</td>
            <td className={td}>{fmtDate(r.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </TableShell>
  );
}

export function AdminStockTable({ invocation }: { invocation: InventoryStockInvocation }) {
  if (isPending(invocation)) return <Loading label="Consultando estoque..." />;
  if (invocation.state === "output-error") return <ErrorBox />;
  if (invocation.state !== "output-available") return null;
  const o = invocation.output;
  if (o.error) return <ErrorBox />;
  if (o.count === 0) return <EmptyBox text="Nenhum produto encontrado para esse filtro de estoque." />;
  const note = o.pagination
    ? `Mostrando ${o.count} de ${o.pagination.total} (página ${o.pagination.page}/${o.pagination.totalPages}${o.pagination.hasNextPage ? "; há mais páginas" : ""})`
    : `${o.count} produto(s)`;
  return (
    <TableShell caption="Estoque por produto" note={note}>
      <thead>
        <tr>
          {["Produto", "Categoria", "Estoque", "Situação"].map((h) => (
            <th key={h} scope="col" className={th}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {o.items.map((i) => (
          <tr key={i.productId}>
            <td className={td}>{i.name}</td>
            <td className={td}>{i.category}</td>
            <td className={td}>{numFmt.format(i.stock)}</td>
            <td className={td}>
              {!i.inStock ? <Pill tone="bad">Esgotado</Pill> : i.lowStock ? <Pill tone="warn">Pouco estoque</Pill> : <Pill tone="good">Ok</Pill>}
            </td>
          </tr>
        ))}
      </tbody>
    </TableShell>
  );
}

export function AdminSalesCard({ invocation }: { invocation: SalesAnalyticsInvocation }) {
  if (isPending(invocation)) return <Loading label="Calculando vendas..." />;
  if (invocation.state === "output-error") return <ErrorBox />;
  if (invocation.state !== "output-available") return null;
  const o = invocation.output;
  if (o.error) return <ErrorBox />;
  if (o.count === 0 || !o.totals) return <EmptyBox text="Nenhuma venda encontrada nesse período." />;
  const stats = [
    { label: "Receita", value: formatPrice(o.totals.revenue, o.currency) },
    { label: "Unidades", value: numFmt.format(o.totals.unitsSold) },
    { label: "Pedidos", value: numFmt.format(o.totals.ordersCount) },
  ];
  return (
    <div className="w-full space-y-2">
      <dl className="grid grid-cols-3 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-border bg-card p-3">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="text-base font-medium text-foreground">{s.value}</dd>
          </div>
        ))}
      </dl>
      <TableShell
        caption="Vendas por produto"
        note={o.range ? `Período: ${fmtDate(o.range.from)} a ${fmtDate(o.range.to)}` : undefined}
      >
        <thead>
          <tr>
            {["Produto", "Categoria", "Unidades", "Pedidos", "Receita"].map((h) => (
              <th key={h} scope="col" className={th}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {o.rows.map((r) => (
            <tr key={r.productId}>
              <td className={td}>{r.name}</td>
              <td className={td}>{r.category}</td>
              <td className={td}>{numFmt.format(r.unitsSold)}</td>
              <td className={td}>{numFmt.format(r.ordersCount)}</td>
              <td className={td}>{formatPrice(r.revenue, r.currency)}</td>
            </tr>
          ))}
        </tbody>
      </TableShell>
    </div>
  );
}

function OutputBlock({ label, text, tone }: { label: string; text: string; tone?: "bad" }) {
  if (!text) return null;
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {/* Focusable so keyboard users can scroll long output. */}
      <pre
        tabIndex={0}
        aria-label={label}
        className={cn(
          "max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-secondary p-2 font-mono text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          tone === "bad" ? "text-red-800 dark:text-red-300" : "text-foreground",
        )}
      >
        {text}
      </pre>
    </div>
  );
}

export function AdminBashResult({ invocation }: { invocation: BashInvocation }) {
  const command = invocation.input?.command;
  const commandBlock = command ? (
    <div>
      <p className="text-xs font-medium text-muted-foreground">Comando</p>
      <pre
        tabIndex={0}
        aria-label="Comando executado"
        className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-secondary p-2 font-mono text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {command}
      </pre>
    </div>
  ) : null;

  if (isPending(invocation)) {
    return (
      <div role="status" aria-live="polite" className="w-full space-y-2 rounded-lg border border-border bg-card p-3">
        <p className="text-sm text-muted-foreground">Executando no sandbox...</p>
        {commandBlock}
      </div>
    );
  }
  if (invocation.state === "output-error") {
    return (
      <div className="w-full space-y-2">
        {commandBlock}
        <ErrorBox />
      </div>
    );
  }
  if (invocation.state !== "output-available") return null;
  const o = invocation.output;
  const failed = !!o.error || o.timedOut || (o.exitCode !== null && o.exitCode !== 0);
  return (
    <section aria-label="Resultado do sandbox" className="w-full space-y-2 rounded-lg border border-border bg-card p-3">
      {commandBlock}
      {o.error ? (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-800 dark:text-red-300">
          Não consegui executar o comando no sandbox agora. Tente novamente em instantes.
        </div>
      ) : (
        <>
          <OutputBlock label="Saída (stdout)" text={o.stdout} />
          <OutputBlock label="Erros (stderr)" text={o.stderr} tone="bad" />
          {!o.stdout && !o.stderr && <p className="text-xs text-muted-foreground">Sem saída.</p>}
          <p className="flex flex-wrap items-center gap-2 text-xs">
            <Pill tone={failed ? "bad" : "good"}>
              {o.timedOut ? "Tempo esgotado" : `Código de saída: ${o.exitCode ?? "—"}`}
            </Pill>
            {o.truncated && (
              <span role="note">
                <Pill tone="warn">Saída truncada</Pill>
              </span>
            )}
          </p>
        </>
      )}
    </section>
  );
}
