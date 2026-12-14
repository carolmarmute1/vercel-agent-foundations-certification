# Decisions

## Tools

- **Categories come from the API.** `getAllCategories` reads `/categories`, and `searchProducts` validates `category` against that live list instead of a hardcoded one. If the catalog changes, the agent follows it; an invalid slug returns `validCategories` so the model can self-correct.
- **Inputs validated with Zod.** Every tool uses `inputSchema` with `.describe()`, trimmed strings and length limits, so the model gets clear parameter docs and bad input is rejected before hitting the API.
- **Errors never look like success.** On API failure, tools return an empty result plus an explicit `error` field. `getProductDetails` distinguishes `found: false` (404) from an API failure (`error`), and reports stock as `{ unknown: true, error }` if only the stock call fails. The instructions tell the agent to relay this rather than guess.
- **Options.** The API has no size/variant field, so `options` returns the product `tags` only; the agent must not invent sizes.
- `returnOrder` is deliberately not implemented here; it arrives with the workflows step.

## Generative UI

- **One component per tool.** `searchProducts` renders `AgentProductList` (responsive grid of image, name, price, link to `/products/{slug}`); `getProductDetails` renders `AgentProductCard` (gallery, description, price, stock, tags, link). Types come from `ShoppingAgentUIMessage` and the `UIToolInvocation` aliases in `lib/agent.ts`, so tool inputs/outputs are typed end to end.
- **Every state is handled.** Loading (skeleton with "Procurando..."), tool failure (`output-error` or `error` field → friendly message, no technical detail), empty results, product not found (`found: false`, shown as info, not error), and unknown stock (shown as "Estoque não verificado", never assumed available).
- **Accessibility.** Loading uses `role="status"`, errors `role="alert"`; images have alt text (gallery thumbnails are labelled buttons with `aria-pressed`); links and buttons are keyboard-reachable with visible focus rings; layouts collapse to a single column on mobile.
- **Text vs. UI.** The agent is told not to repeat what the UI shows, to keep a short summary, and not to offer actions that don't exist (checkout, add to cart).
- **`getAllCategories` has no UI.** It is a lookup the model uses to pick valid slugs; showing raw category data adds noise, so the chat renders `null` for it.
- **Chat state survives resizing.** The `Chat` instance and the input text live in `AgentChatProvider`, mounted above the Sidebar, so crossing the 768px breakpoint (desktop panel ↔ mobile Sheet, which unmounts `AgentChat`) no longer resets the conversation. The instance is built in one place (`createShoppingChat`), so a transport swap or stream resumption changes only that function.
- **No false "empty" notice.** When one reply makes several `searchProducts` calls, the "Nenhum produto encontrado" state shows only for the last search and only if no other search in that message returned results; loading and error states are unchanged.
- **Labelled input and submit.** The textarea has `aria-label="Mensagem para o assistente"` (placeholder unchanged), and the submit button has a Portuguese `aria-label` ("Enviar mensagem", or "Aguardando resposta" while streaming) overriding the component's English default.

## Workflows – retorno

- **Steps separados.** `returnFlow` chama `getOrderStep`, `notifyReturnInProcessStep`, `preauthorizeRefundStep` e `createReturnStep`, cada um com `"use step"`. Cada step é reexecutado e cacheado de forma independente.
- **Sem repetir efeitos.** Se `createReturnStep` falha, só ele roda de novo; os steps já concluídos são reproduzidos do log de eventos, então o cliente não recebe outra notificação nem outra pré-autorização.
- **Erros transitórios x definitivos.** Erros de rede, 5xx, 408 e 429 são relançados e o runtime tenta de novo (padrão: 3 retries). Respostas 4xx (pedido inexistente, entrada inválida) viram `FatalError` e não geram retry.
- **Chat sem bloqueio.** `returnOrder` só chama `start(returnFlow, [orderId, reason])` e devolve `{ started, runId, orderId }` na hora. O agente confirma que a devolução foi iniciada, nunca que o reembolso foi pago; falha ao iniciar volta como `error`.

## Chat durável

- **WorkflowAgent em vez de ToolLoopAgent na rota.** `chatFlow` (`"use workflow"`) roda o loop do agente dentro do workflow; cada chamada ao modelo vira um step durável com retry automático, e a resposta sai pelo stream do run (`getWritable<ModelCallStreamPart>()`). Modelo e instruções vêm de `lib/shopping-config.ts`, compartilhados com `shoppingAgent`, que continua existindo só para os tipos de UI.
- **`"use step"` no `execute` de todas as tools.** Chamadas à API da loja são I/O de rede: como steps, ganham retry e ficam registradas no log do run. `returnOrder` precisa disso porque `start()` (efeito colateral) tem de rodar em step, para não disparar de novo num replay do workflow.
- **O que muda no transport.** `createShoppingChat()` passa a usar `WorkflowChatTransport` (api `/api/chat`), que lê o header `x-workflow-run-id` e entende o chunk de reset quando um step é repetido. A rota devolve esse header, converte com `createModelCallToUIChunkTransform` e mantém o `onError` que loga no servidor e devolve mensagem genérica. A retomada de stream (`/api/chat/[id]/stream`) ainda não foi implementada.

## Ajustes do agente

- **`sort` no `searchProducts`.** A API não ordena, e cortar em 10 antes de ordenar daria o "mais barato" errado. Com `sort`, a tool busca todos os produtos que casam com o filtro (páginas de 100, até 10 páginas), ordena por preço no servidor e só então limita a 10.
- **Sempre uma frase após a tool.** As instruções exigem uma frase curta de resposta depois de qualquer tool, mesmo com os cards na tela, e texto citando produto e preço nas perguntas de "mais barato/mais caro".
- **Devolução sem promessas.** O agente diz apenas que a devolução foi iniciada e está sendo processada; não promete e-mails, atualizações nem prazo de reembolso, porque o fluxo não garante nada disso.

## Reconexão após refresh

- **Como funciona.** Ao enviar, o transport guarda o `x-workflow-run-id` em `localStorage` (`active-workflow-run-id`) e salva o histórico (`shopping-chat-messages`). Ao montar, o provider restaura as mensagens e, se houver run ativa, chama `chat.resumeStream()`. O transport pede `GET /api/chat/{runId}/stream?startIndex=N`; a rota valida o id (400/404 sem detalhes internos), relê a run desde o início e aplica o mesmo `createModelCallToUIChunkTransform`, pulando os `N` chunks que o cliente já tem. `onChatEnd` apaga a chave quando a resposta termina; `onFinish` salva a conversa completa.
- **Por que `localStorage`.** O run id precisa sobreviver ao refresh e ser lido de dentro do transport (fora do React), sem backend de sessão. Todo acesso tem `try/catch`: se o storage falhar, o chat funciona, só não retoma.
- **Sem duplicação.** Durante uma resposta, só se persiste o histórico até a mensagem do usuário, sem a resposta parcial do assistente. A retomada reproduz a resposta inteira a partir do chunk 0, então texto e tool calls entram uma única vez. O restore roda uma vez por provider (guarda contra StrictMode e contra a troca desktop/mobile).
- **Limitações.** Mensagens ficam só naquele navegador e não há limpeza nem expiração (a retenção da run no Workflow não é controlada aqui). Se a run sumir, a chave é descartada e a resposta em andamento se perde. Se a aba fechar após a run terminar e antes do `onChatEnd`, a próxima abertura reproduz a resposta pronta. Conversas muito longas podem estourar a cota do `localStorage` (a gravação falha em silêncio). Retomada entre abas simultâneas não é tratada.

## Agente admin

- **Auth no servidor.** A senha vem só de `ADMIN_PASSWORD` (nunca no código, em `NEXT_PUBLIC_` ou em respostas de tools); sem a variável, o login falha fechado. O cookie `admin_session` é `httpOnly`, `SameSite=Strict`, `Secure` em produção, com `path=/` (precisa cobrir `/api/admin/*`) e guarda um token assinado com expiração de 8h (`<exp>.<hmac>`), não a senha. A senha é comparada por hash SHA-256 em tempo constante. O `proxy.ts` protege `/admin/*` (redirect) e `/api/admin/*` (401 JSON), e as rotas verificam de novo.
- **Login.** Limite de 5 falhas por IP em 15 min, em memória, com a mesma mensagem genérica para senha errada, bloqueio ou falta de configuração. Em serverless o contador é por instância e reinicia a frio: reduz força bruta, não a impede por completo.
- **Tools somente leitura.** `lib/admin-tools.ts` (tickets, devoluções, estoque, vendas, mais `searchProducts`/`getAllCategories` reaproveitadas) só lê. Inputs com Zod (datas validadas, limite de 100 linhas), `"use step"` e erros genéricos sem detalhes da API; falha devolve lista vazia + `error`, nunca sucesso inventado. O e-mail do cliente nos tickets é omitido. As tools não são importadas pelo agente da loja.
- **Workflow durável e isolamento.** `adminChatFlow` usa `WorkflowAgent` com `backOfficeInstructions` (só leitura, só dados das tools, pt-BR por padrão). A rota de stream do admin só serve runs de `adminChatFlow` e a da loja recusa essas runs, para um run id da loja ou do admin não dar acesso ao outro.
- **UI.** Tabelas e cards com estados de carregamento, vazio e erro (`role="status"`/`alert`), `caption` e `scope`, rolagem horizontal focável, status por texto e não só por cor. Conversa e reconexão após refresh seguem o padrão da loja, com chaves próprias (`admin-*`). Como o `localStorage` guarda dados de back-office, ele é limpo ao sair.
- **Limitações.** Sem sandbox/bash/memória (etapa 2): cálculos longos ficam limitados aos totais das tools. Usuário único com senha compartilhada, sem auditoria nem CSRF além do `SameSite=Strict`.

## Sandbox e memória
- **Por que sandbox:** os números do admin (taxa de devolução, tendências, joins vendas × devoluções) eram estimados pelo modelo. A tool `bash` executa bash/python3 num Vercel Sandbox (microVM isolada), nunca no servidor Next. A tool existe só em `lib/admin-tools.ts`/`adminChatFlow`; o agente da loja não importa `lib/sandbox.ts`.
- **Persistência (padrão mais simples do guia):** um único sandbox nomeado (`admin-agent-sandbox`), persistente — ao parar, o SDK tira snapshot e o próximo `Sandbox.get` retoma. Há um só admin (uma senha), então o sandbox é compartilhado entre sessões admin, não um por sessão. Snapshot expira em 7 dias; a memória some se ninguém usar o sandbox nesse período.
- **Sem segredos no sandbox:** nenhum `env` é passado em `create` nem em `runCommand`; a autenticação do SDK é por OIDC (`VERCEL_OIDC_TOKEN`). O sandbox só recebe dados que o agente copia via comando. O sandbox tem acesso à internet (padrão do SDK); não restringi a rede.
- **Limites:** comando ≤ 8.000 caracteres (Zod); timeout de 30 s por comando (SIGKILL); stdout e stderr truncados em 10.000 caracteres cada, com `truncated: true` sinalizado na UI e no resultado. Erros do sandbox são capturados dentro do step (sem retry automático, para não reexecutar comando não idempotente), logados no servidor (`[admin-sandbox]`) e o cliente recebe só mensagem genérica.
- **Memória:** `memories.md` no sandbox, lido no início de cada run por `readMemories` (step durável, últimos 8.000 caracteres) e inserido nas instruções em `adminChatFlow`. Escrita pela tool `saveMemory` (uma frase ≤ 300 caracteres, só quando o admin pede "lembre que…"), que acrescenta `- AAAA-MM-DD: texto`. Arquivo limitado a 20.000 caracteres.
- **O que a memória guarda:** preferências e fatos úteis do admin (ex.: "prefere taxas em %"). **Não guarda:** senhas, chaves, tokens, segredos, nem dados pessoais de clientes. Dupla proteção: instruções do agente + filtro no servidor em `saveMemory` (recusa palavras como senha/token/key, prefixos de chaves, strings opacas longas, e-mails e telefones).
- **Limitações:** o filtro é heurístico (pode recusar texto legítimo e não pega tudo); o `bash` ainda consegue editar `memories.md` apesar da instrução contrária, e o texto da memória entra no prompt (risco de prompt injection de baixa gravidade, pois só o admin escreve nela); não há tool para apagar memórias (remover manualmente no sandbox); sem scripts de apoio — o guia não os exige, o agente escreve o python na hora; concorrência em `saveMemory` é read-modify-write sem lock; o sandbox compartilhado é visto por qualquer sessão admin.
- **Na Vercel:** exige Sandbox disponível no plano/time; `VERCEL_OIDC_TOKEN` é injetado automaticamente. Localmente, `vercel link && vercel env pull` (token dura ~12 h).
- **Escopo do agente admin (ajuste):** continua focado em back-office, mas pode usar `bash` para qualquer cálculo, análise dos dados das tools, listar arquivos do sandbox e ler/editar `memories.md`, sem recusar por "não ser dado da loja". Segue recusando conversa geral, código para outros fins e qualquer coisa sem relação com a loja ou o sandbox. As regras de segurança não mudaram: nunca ler variáveis de ambiente ou segredos, nunca gravar senhas ou dados pessoais na memória, nunca inventar resultados. Novas notas continuam preferindo `saveMemory` (que filtra conteúdo); editar/remover via bash só quando o admin pedir explicitamente, e nesse caminho o filtro do servidor não se aplica (apenas a instrução do agente).

## Auditoria das tools admin
- Comparadas com `lib/api.ts` e o OpenAPI da loja. Já expostas: tickets (from, to, status, priority, category, assignee, limit), devoluções (from, to, status, decision, limit), estoque (productIds, lowStock, inStock, page, limit), vendas (from, to, productId).
- Faltava: limite máximo de tickets/devoluções era 100 (API aceita 500) e de estoque 100 (API 200); devoluções sem `order` (pedido associado), `notes`; tickets sem `lastMessageAt`; paginação de estoque sem `limit/hasNextPage/hasPreviousPage`; nenhum sinal de truncamento em tickets/devoluções (a API não tem páginas para eles).
- Corrigido: limites alinhados à API; `order {id,total,status}` e `notes` em devoluções; `limit` e `truncated` (resultado ≥ limite) em tickets e devoluções; paginação completa no estoque; instruções mandam paginar (`page + 1`) e avisar quando truncado. O e-mail do cliente continua omitido de propósito.
- `lib/types.ts`: `Return.status` e `decision` estavam fora do spec (`processed`/sem `needs_info`); agora `pending|processing|completed` e `approved|rejected|needs_info`.
- Vendas não têm paginação nem limite na API; `totals`, `range` e `days` já voltavam ao modelo.
