# Decisões de projeto

Registro do que foi decidido, por quê, e onde o StakeForge diverge de propósito do Bet-Analytix (a referência funcional descrita em `mapa-tecnico-bet-analytix.md`).

## 1. Correções: bugs do original que não foram replicados

| #   | No original (mapa, §1 item 10, §6 e §9)                                                 | No StakeForge                                                                                                                                          | Onde                                                         |
| --- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| 1   | Duas taxas de acerto para os mesmos dados: 35,56 % (Estatísticas) e 35,52 % (Analyzer). | Uma única definição em todo o sistema: `vitórias / (vitórias + derrotas)`, com meio ganha/meio perdida valendo 0,5 e reembolsadas fora do denominador. | `core/stats.ts` (`outcomeWeights`), `formulas.md`            |
| 2   | Soma por status no Analyzer (1952) diferente do total de apostas (1951).                | A classificação é exaustiva e mutuamente exclusiva (`betOutcome`); a soma por status é sempre igual ao total. Testado em `core/test` e na API.         | `core/bet.ts`                                                |
| 3   | Heading "undefined" no Analyzer.                                                        | O título vem do bankroll/balanço carregado; enquanto carrega há skeleton, e fonte inexistente mostra estado de erro com ação.                          | `web/pages/Analyzer.tsx`                                     |
| 4   | TIR travada em 1000 %.                                                                  | XIRR real (Newton-Raphson + bisseção). Sem raiz ou sem convergência, mostra "—" em vez de um teto arbitrário.                                          | `core/returns.ts`                                            |
| 5   | Calculadoras sem saída visível com os valores padrão.                                   | Todo cálculo mostra o resultado ao vivo, já com os valores iniciais; entrada inválida mostra mensagem no lugar do resultado.                           | `web/pages/Calculators.tsx`                                  |
| 6   | Exemplo de /risings com coluna "Ganho" inconsistente com Valor × odd.                   | O exemplo é calculado pela mesma função das progressões reais: `ganho = valor × odd`, e o valor do passo seguinte é o ganho do anterior.               | `core/risings.ts`                                            |
| 7   | Optimizer mostrava moeda da conta (USD) mesmo com bancas em R$/€.                       | A moeda segue a do bankroll de origem; na fonte Aleatório, a moeda escolhida (padrão: a das Configurações).                                            | `web/pages/Optimizer.tsx`                                    |
| 8   | Faixas de odd/valor com fronteiras ambíguas.                                            | Faixas semiabertas `[min, max)`, sem sobreposição nem buraco.                                                                                          | `core/analyzer.ts`                                           |
| 9   | Balanços somando bankrolls de moedas diferentes.                                        | Nunca soma sem converter: taxa manual por moeda ou exibição por moeda.                                                                                 | `api/routes/balancesheets.ts`, `web/pages/BalanceSheets.tsx` |
| 10  | Carregamentos longos com spinner.                                                       | Skeletons do formato do conteúdo; agregados em cache por bankroll no servidor, invalidado a cada escrita.                                              | `api/services.ts`, `web/components/ui.tsx`                   |

## 2. Fora do escopo, por regra do projeto

Login/contas, assinatura Premium, comunidade (/activities, /following), anúncios, tutoriais em vídeo e qualquer serviço online. Tudo o que era "Premium" está liberado. Não há telemetria.

## 3. Marca e identidade

Recriada a funcionalidade, não a marca: nome, logo (`apps/web/public/logo.svg`, desenho original), textos e código são próprios. Nenhum arquivo, imagem ou trecho de bundle do Bet-Analytix foi copiado. O layout segue o padrão da categoria (sidebar, cards de KPI, drawers à direita, modais centrais), escolha registrada em `PRODUCT.md`. As consultas ao site original foram feitas somente em modo leitura.

## 4. Arquitetura

- **Monorepo npm workspaces** (`packages/core`, `packages/client`, `apps/api`, `apps/web`). npm em vez de pnpm para não exigir instalação extra.
- **`packages/core` puro:** nenhuma fórmula fora dele. A interface importa o core diretamente para os cálculos ao vivo (modal de aposta, calculadoras, exemplo de progressão), então o número visto ao digitar é o mesmo que a API grava.
- **Precisão:** somas em micro-unidades inteiras e `decimal.js` nos produtos; valores guardados como `REAL` no SQLite e arredondados só na exibição.
- **Lucro e resultado gravados na aposta:** a API recalcula `profit`/`outcome` a cada escrita. Listagens, filtros e ordenação por lucro usam SQL direto, o que mantém a lista rápida com dezenas de milhares de apostas.
- **Uma porta só em produção:** a API serve o build da interface (`npm start`, http://localhost:4317). Em desenvolvimento, o Vite (5173) faz proxy de `/api`.
- **Vite 5** (e não 6) para compartilhar a mesma versão com o Vitest e evitar dois Vites no monorepo.
- **SQLite + Drizzle + migrations:** banco em `./data/stakeforge.db`, modo WAL. Restaurar um `.db` valida o arquivo em cópia temporária antes de trocar o banco aberto.

## 5. API

- Prefixo `/api/v1`; OpenAPI gerado dos schemas Zod; Swagger em `/api/docs`.
- **Autenticação:** chamadas de loopback (127.0.0.1/::1) não precisam de chave, porque o uso principal é local. De fora da máquina exige `X-API-Key`; as chaves são guardadas só como hash, com escopos `read`/`write`, e exibidas uma única vez.
- O servidor escuta em `127.0.0.1` por padrão; expor na rede exige `HOST=0.0.0.0` no `.env`. CORS desligado por padrão (`CORS_ORIGINS`).
- **Erros padronizados:** `{ error: { code, message, details? } }` com HTTP coerente (400/401/403/404/409/422).
- **Idempotency-Key** nas criações: repetir a chamada devolve a mesma resposta sem duplicar.
- **Webhooks:** POST assinado com HMAC-SHA256 (`X-StakeForge-Signature`), até 3 tentativas com backoff e registro de cada entrega.
- **Exclusão de itens de configuração em uso:** responde 409 com a contagem; o cliente escolhe reatribuir (`?reassignTo=`) ou remover o vínculo (`?force=true`).

## 6. Interface

- **Idioma:** as strings PT-BR são as próprias chaves do i18next; o dicionário `en` traduz. Sem chave técnica intermediária, o texto ausente em inglês cai no português em vez de aparecer como código.
- **Filtros na URL** do detalhe do bankroll: dá para recarregar, voltar e compartilhar o link local; o card "X apostas em pendente" é só um link com `?status=pending`.
- **Liquidar rápido** direto na linha: atualiza KPIs, gráfico e total do mês sem abrir modal.
- **Exclusões** pedem confirmação; "Apagar tudo" pede duas, a segunda digitando `APAGAR TUDO`.
- **Tema** escuro por padrão e claro, ambos por variáveis CSS; a escolha é aplicada antes do primeiro paint para não piscar.
- **Campos de data e hora** usam o seletor nativo do navegador (acessível, teclado, mobile). O formato exibido dentro do campo segue a língua do navegador/sistema, não a do app; em um navegador em português aparece `dd/mm/aaaa`. O valor gravado é sempre ISO no fuso configurado.
- **Datas** no fuso configurado (padrão `America/Sao_Paulo`), tanto na exibição quanto nos agrupamentos por dia/mês/hora.
- **Bankroll fixado na sidebar:** o último visitado fica guardado no navegador e continua fixado nas outras telas.

## 7. Dados de demonstração

`npm run seed:demo` cria 2 bankrolls (BRL e EUR), cerca de 2000 apostas com todos os status e tipos, transações e uma progressão, com gerador determinístico. `npm run seed:reset` esvazia o banco e recria só os esportes padrão.

## 8. Testes

- Core: Vitest com cobertura ≥ 95 % e fixture "golden" conferida à mão.
- API: testes de integração contra um banco temporário por arquivo de teste.
- E2E: Playwright em banco próprio (`data/e2e.db`), com axe e captura de telas nos dois temas.
- Nos testes de integração e E2E o tipo `any` é permitido para inspecionar corpos JSON; no código de produção, não.
