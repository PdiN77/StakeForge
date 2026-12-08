# Fórmulas do StakeForge

Todas as fórmulas vivem em `packages/core` (TypeScript puro, sem I/O) e são usadas tanto pela API quanto pela interface. As somas monetárias usam um acumulador em micro-unidades (`Sum`, em `num.ts`) e `decimal.js` nos produtos de odds, para que `0,1 + 0,2` não vire `0,30000000000000004`. Percentuais são guardados como fração (0–1) e só viram `%` na exibição.

Convenção: `stake` = valor apostado; `odd` = cotação decimal; "liquidada" = qualquer status diferente de pendente.

## 1. Aposta individual (`bet.ts`)

| Grandeza                | Fórmula                                     |
| ----------------------- | ------------------------------------------- |
| Ganho potencial         | `stake × odd`                               |
| Lucro potencial         | `stake × odd − stake`                       |
| Probabilidade implícita | `1 / odd`                                   |
| EV (valor)              | `p × odd − 1` (p = probabilidade 0–1)       |
| Lucro esperado          | `stake × EV`                                |
| Kelly (fração da banca) | `(b×p − q) / b`, `b = odd − 1`, `q = 1 − p` |
| CLV da aposta           | `odd / odd_fechamento − 1`                  |

### Lucro por status (`betProfit`)

| Status       | Lucro                                       |
| ------------ | ------------------------------------------- |
| Ganha        | `stake × (odd − 1)`                         |
| Perdida      | `−stake`                                    |
| Reembolsada  | `0`                                         |
| Meio ganha   | `stake/2 × (odd − 1)`                       |
| Meio perdida | `−stake/2`                                  |
| Cashout      | `valor_cashout − stake`                     |
| Pendente     | `0` (pendentes ficam fora de todo agregado) |

Ajustes:

- **Aposta grátis (freebet):** a perda é `0` (o stake não foi pago) e o cashout rende `valor_cashout`.
- **Comissão:** só incide sobre lucro positivo: `lucro × (1 − comissão%)`. A comissão da aposta, quando informada, prevalece sobre a da casa.

### Múltipla

- Odd total = `Π odds`; uma seleção reembolsada entra com odd `1`.
- Fator de cada seleção: ganha → `odd`; perdida → `0`; reembolsada → `1`; meio ganha → `(odd + 1)/2`; meio perdida → `0,5`.
- Lucro = `stake × (Π fatores − 1)`. Uma seleção perdida já define o resultado (fator 0), mesmo com outras pendentes.

### Sistema

- Para `n` seleções e tamanhos `k`, geram-se todas as combinações `C(n, k)`. Sistemas nomeados somam tamanhos: Trixie (3 seleções: duplas + tripla = 4 apostas), Patent (7), Yankee (11), Lucky 15 (15), Canadian (26), Lucky 31 (31), Heinz (57), Lucky 63 (63).
- O stake total é dividido igualmente entre as combinações; cada combinação é avaliada como uma múltipla.
- Lucro do sistema = soma dos lucros das combinações. Enquanto alguma combinação estiver pendente (e não perdida), o sistema fica pendente.

### Classificação do resultado (`betOutcome`)

`pending`, `win`, `loss`, `half_win`, `half_loss`, `void`, `cashout_pos`, `cashout_neg`, `cashout_even`. O cashout é separado pelo **sinal do lucro**; sistemas liquidados também. **A soma das contagens por resultado é sempre igual ao total de apostas.**

## 2. Agregados do bankroll (`stats.ts`)

Só apostas liquidadas entram, salvo indicação.

| Métrica                | Definição                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| Apostas                | todas, incluindo pendentes                                                                  |
| Valor total apostado   | `Σ stake`                                                                                   |
| Lucro                  | `Σ lucro`                                                                                   |
| ROI                    | `lucro / valor apostado`                                                                    |
| Progressão             | `lucro / banca inicial` (— se a banca inicial é 0)                                          |
| Capital atual          | `banca inicial + depósitos − retiradas + lucro − stake em aberto (pendentes)`               |
| Taxa de acerto (única) | `vitórias / (vitórias + derrotas)`                                                          |
| Odd média              | média simples das odds                                                                      |
| Odd média ponderada    | `Σ(odd × stake) / Σ stake`                                                                  |
| Valor médio            | `valor apostado / nº de liquidadas`                                                         |
| Lucro médio por aposta | `lucro / nº de liquidadas`                                                                  |
| Fator de lucro         | `lucro bruto / perda bruta`                                                                 |
| Razão valor/lucro      | `valor apostado / lucro`                                                                    |
| Apostas por dia        | `apostas / dias de calendário entre a primeira e a última (inclusive)`, no fuso configurado |
| Maior ganho / perda    | maior lucro positivo / maior prejuízo de uma aposta                                         |
| Lucro esperado         | `Σ stake × (p × odd − 1)` das apostas com probabilidade informada                           |

### Taxa de acerto: uma única definição

Pesos por resultado: ganha = 1 vitória; perdida = 1 derrota; meio ganha = 0,5 vitória; meio perdida = 0,5 derrota; cashout positivo = 1 vitória; cashout negativo = 1 derrota; reembolsada e cashout neutro não contam. A mesma definição vale para cards, drawer de estatísticas, Analyzer e API.

### Sequências

Maior sequência de vitórias/derrotas em ordem cronológica (`placedAt`). Reembolsadas e cashouts neutros são ignorados por padrão; a opção "aposta reembolsada interrompe a sequência" (Configurações) faz com que zerem a contagem.

### Drawdown máximo

Maior queda pico→vale da curva de capital (que inclui depósitos e retiradas). O percentual é relativo ao pico.

### CLV

- CLV médio = média de `odd / odd_fechamento − 1` nas apostas com odd de fechamento.
- CLV ponderado = `Σ(CLV × stake) / Σ stake` das mesmas apostas.
- Também são contadas as apostas acima e abaixo da linha de fechamento.

## 3. Retorno no tempo (`returns.ts`)

### TWR (retorno ponderado pelo tempo)

`TWR = Π(1 + r_i) − 1`. Cada depósito ou retirada fecha um sub-período; `r_i = lucro do sub-período / capital no início do sub-período`. Depósitos e retiradas mudam o capital, mas não geram retorno. Se um sub-período com lucro começa com capital ≤ 0, o resultado é "—".

### TIR (XIRR)

Fluxos datados: banca inicial e depósitos negativos; retiradas e capital final positivos. Resolve `Σ fluxo_i / (1 + r)^(dias_i/365) = 0` por Newton-Raphson com bisseção de reserva. **Quando não há raiz** (fluxos sem troca de sinal, tudo na mesma data, ou não converge) a interface mostra **"—"** em vez de um número enganoso.

## 4. Analyzer (`analyzer.ts`)

Cada tabela agrupa as apostas por uma dimensão e calcula, por grupo: apostas, valor apostado, lucro, ROI, taxa de acerto e odd média, com as mesmas definições acima.

- Faixas de odd, de valor e de EV são semiabertas `[min, max)`, sem sobreposição nem buraco: toda aposta cai em exatamente uma faixa.
- Dia da semana, hora, mês e ano usam o fuso configurado.
- Calendário: lucro e nº de apostas por dia, pela data da aposta no fuso configurado.

## 5. Optimizer (`optimizer.ts`)

Simulação de estratégias de stake:

- **Fonte Bankroll:** reamostra (com reposição) os resultados reais liquidados do bankroll: odd e resultado de cada aposta.
- **Fonte Aleatório:** `n` apostas com odd fixa e probabilidade de acerto informada.
- **Estratégia:** valor base; após vitória/derrota aplica `×` ou `+` sobre o "último valor" ou o "valor base"; opção "voltar ao valor base após vitória". Presets (valores iniciais, todos editáveis): Flat (valor fixo), Martingale (×2 sobre o último valor após derrota; volta ao valor base após vitória), D'Alembert (+10 após derrota e −10 após vitória, sobre o último valor), Custom % (stake como percentual do capital corrente, +1 ponto após derrota, volta à base após vitória) e Kelly (meio Kelly sobre o capital corrente).
- Limites: stake mínimo/máximo, nunca acima do capital; "parar na quebra" encerra a simulação quando o capital não cobre o stake mínimo.
- **Monte Carlo:** 1–1000 simulações com gerador `mulberry32`. A mesma semente produz exatamente os mesmos resultados.
- **Saídas:** capital final, lucro, ROI, drawdown máximo e maior stake da simulação em destaque; distribuição do capital final (mediana, p5, p95) e probabilidade de quebra; faixa p5–p50–p95 ao longo das apostas.

## 6. Valores progressivos (`risings.ts`)

O valor de cada passo é o retorno do passo anterior: `valor_1 = valor inicial`, `ganho_i = valor_i × odd_i`, `valor_{i+1} = ganho_i`. Lucro acumulado no passo `i` = `ganho_i − valor inicial`. Exemplo (valor inicial 100,00): odds 1,52 → 1,60 → 1,45 → 1,51 → 1,51 dão ganhos 152,00 → 243,20 → 352,64 → 532,49 → 804,05. Um passo perdido encerra a progressão.

## 7. Calculadoras (`calculators.ts`)

| Calculadora                    | Fórmula                                                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Dutching                       | `stake_i = total × (1/odd_i) / Σ(1/odd)`; retorno igual em qualquer resultado = `total / Σ(1/odd)`                   |
| Surebet                        | há arbitragem se `Σ(1/odd) < 1`; stakes como no dutching; lucro garantido = `retorno − total`                        |
| Distribuição de apostas        | para cada resultado `i`: retorno = `stake_i × odd_i`, lucro = `retorno − Σ stake`                                    |
| Cotação ao vivo para cobrir    | `stake_ao_vivo = stake_pré × odd_pré / odd_ao_vivo`; resultado = `stake_pré × odd_pré − (stake_pré + stake_ao_vivo)` |
| Probabilidades de cotação      | `p = 1 / odd_decimal` (aceita decimal, fracionária e americana)                                                      |
| Lucros a adquirir              | `stake = lucro desejado / (odd − 1)`                                                                                 |
| ROI %                          | `lucro / valor apostado`                                                                                             |
| Valor (%) em função do capital | `stake = capital × % / 100`                                                                                          |
| Payout (RTP) e margem          | `payout = 1 / Σ(1/odd)`; `margem = Σ(1/odd) − 1`; odd justa = `odd × Σ(1/odd)`                                       |
| Kelly                          | `f = ((odd − 1) × p − (1 − p)) / (odd − 1)`; `stake = capital × f × fração` (0 se `f ≤ 0`)                           |
| Conversor de odds              | fracionária `a/b` → `1 + a/b`; americana `+x` → `1 + x/100`, `−x` → `1 + 100/x`; probabilidade → `1/p`               |

## 8. Balanços

Um balanço consolida vários bankrolls. Com moedas diferentes, **nunca se soma sem converter**: ou o usuário informa uma taxa manual por moeda para a moeda-base (cada valor é multiplicado pela taxa antes da soma), ou a tela mostra um bloco por moeda.

## 9. Verificação

`packages/core/test` cobre cada fórmula com casos calculados à mão, incluindo a fixture "golden" (conjunto fixo de apostas com todos os agregados conferidos). Cobertura exigida: ≥ 95 %.
