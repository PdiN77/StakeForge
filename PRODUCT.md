# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Definido pelo usuário: monorepo TypeScript com npm workspaces.

- `packages/core`: motor de cálculo puro (sem I/O), compartilhado por API e UI.
- `packages/client`: cliente TypeScript da API.
- `apps/api`: Node + Fastify, SQLite (better-sqlite3 + Drizzle ORM com migrations), Zod, OpenAPI 3, Swagger UI.
- `apps/web`: React + Vite + TypeScript + Tailwind + componentes estilo shadcn/ui + TanStack Query/Table + Recharts + react-hook-form + i18next.
- Testes: Vitest (unit + integração), Playwright (E2E, Chromium).
- Uma porta em produção (`http://localhost:4317`), banco em `./data/stakeforge.db`. Windows, macOS e Linux. Docker opcional.

## Users

Um único apostador esportivo que registra e analisa as próprias apostas na própria máquina, acompanhado de sistemas automatizados (bots, planilhas, scripts) que lançam e liquidam apostas pela API com frequência.

O registro acontece sobretudo no desktop, em lote: muitas apostas lançadas e liquidadas de uma vez. Densidade de informação e operação por teclado importam mais que toque. O layout mobile (390 px) precisa funcionar, mas não é o cenário principal.

## Product Purpose

StakeForge é um sistema local de gestão e análise de apostas esportivas: bankrolls, apostas (simples, múltipla, sistema), estatísticas, Analyzer, Optimizer (Monte Carlo), balanços, valores progressivos e calculadoras, com API REST para integração.

Sucesso significa: números corretos e consistentes em todas as telas, resposta rápida com dezenas de milhares de apostas, e uma API confiável o bastante para outros sistemas escreverem nela sem supervisão.

## Positioning

Equivalente funcional de um gestor de apostas online, porém inteiramente local: sem login, sem conta, sem assinatura, sem comunidade, sem anúncios e sem dependência de serviço online em tempo de execução. Os dados ficam em um arquivo SQLite do usuário. Onde a referência é inconsistente (taxa de acerto, soma de status, TIR, exemplo de progressão, calculadoras sem saída), o StakeForge implementa a versão correta.

## Operating Context

- Referência funcional: Bet-Analytix, documentado em `docs/mapa-tecnico-bet-analytix.md`. Recria-se a funcionalidade, não a marca: nada de logo, imagens, textos de marketing ou código da referência.
- Fluxo principal: bankroll → lista de apostas por mês → lançar/liquidar apostas → estatísticas, filtros, calendário → Analyzer por dimensão.
- Escrita automatizada pela API (`X-API-Key`, escopos `read`/`write`, webhooks HMAC, `Idempotency-Key`).
- Import/Export CSV e XLSX; backup/restauração em JSON e cópia do `.db`.

## Capabilities and Constraints

- Volume alvo: dezenas de milhares de apostas com folga; meta de < 300 ms por tela com 2000 apostas.
- Moeda é por bankroll; nunca somar moedas diferentes sem taxa de conversão.
- Aritmética decimal segura; arredondar só na exibição (2 casas; odds com 2–3 casas).
- Uma única definição de taxa de acerto em todas as telas; contagens por status sempre somam o total.
- Status: Pendente, Ganha, Perdida, Reembolsada/Void, Meio ganha, Meio perdida, Cashout.
- A UI consome exclusivamente a API; nenhuma leitura direta do banco pelo front.
- API escuta em 127.0.0.1 por padrão; `HOST=0.0.0.0` é opção documentada.
- Idiomas: PT-BR (padrão) e EN. Formatos de odd: decimal, fracionária, americana. Temas: escuro (padrão) e claro.
- Fora de escopo: login, contas, Premium, comunidade (atividades, seguimentos), compartilhamento público, anúncios.

## Brand Commitments

Nome: StakeForge. Identidade visual própria (logo SVG original e simples, paleta própria), com layout e fluxo de uso equivalentes aos da referência.

Preferência permanente (escolhida pelo usuário em 07/12/2026): o padrão da categoria, executado a sério. Painel escuro azul-marinho, cards arredondados, verde para lucro e vermelho para prejuízo, azul para ações. Régua de acabamento: Bet-Analytix.

## Evidence on Hand

- `docs/mapa-tecnico-bet-analytix.md`: mapa de telas, campos, fórmulas validadas e agregados reais usados como fixture "golden" (lucro 57425,11; apostado 222177,30; ROI 25,85%; banca 10000; Progressão 574,25%; capital 66950,11 com 475,00 em curso; fator de lucro 1,43).
- Não há depoimentos, clientes, benchmarks nem dados reais do usuário no repositório; dados de demonstração são gerados por `npm run seed:demo` e são fictícios.

## Product Principles

1. O número certo vem antes de tudo: uma definição por métrica, a mesma em toda tela e na API.
2. Local e do usuário: os dados não saem da máquina e o sistema funciona sem rede.
3. Feito para lote e teclado: lançar e liquidar muitas apostas rápido é o caso comum.
4. A API é cidadã de primeira classe: tudo que a UI faz, um script também faz.
5. Filtro é verdade única: o que está filtrado vale para lista, KPIs, gráfico e estatísticas.

## Accessibility & Inclusion

Acessibilidade básica verificada com axe no Playwright: labels em todos os campos, foco visível, navegação por teclado. Lucro e prejuízo não dependem só de cor (sinal e texto acompanham verde/vermelho).
