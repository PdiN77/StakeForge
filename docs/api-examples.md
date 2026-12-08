# API do StakeForge: exemplos

- Base: `http://localhost:4317/api/v1`
- Referência completa e testável: `http://localhost:4317/api/docs` (Swagger) e `http://localhost:4317/api/openapi.json`
- Corpo e resposta em JSON. Datas em ISO 8601 (UTC). Percentuais em fração (ROI `0.0706` = 7,06 %), exceto `commission` e `probability` das apostas, que são 0–100.

## Autenticação

Chamadas feitas da própria máquina (127.0.0.1 / ::1) não precisam de chave. De outra máquina, envie `X-API-Key`. Crie a chave em Configurações → Chaves de API (ou `POST /api-keys`); ela aparece uma única vez. Escopo `read` permite GET; `write` permite também POST/PUT/PATCH/DELETE.

Para aceitar conexões externas, defina `HOST=0.0.0.0` no `.env`. Para chamadas de navegador de outra origem, defina `CORS_ORIGINS`.

```bash
curl http://192.168.0.10:4317/api/v1/bankrolls -H "X-API-Key: sf_xxxxxxxxxxxxxxxxxxxxxxxx"
```

## Erros

Sempre no mesmo formato, com o status HTTP coerente:

```json
{ "error": { "code": "not_found", "message": "Bankroll não encontrado(a).", "details": null } }
```

| HTTP | `code`             | Quando                                                   |
| ---- | ------------------ | -------------------------------------------------------- |
| 400  | `validation_error` | corpo/parâmetro inválido; `details` lista campo e motivo |
| 401  | `unauthorized`     | chave ausente ou inválida (fora de localhost)            |
| 403  | `forbidden`        | chave sem o escopo necessário                            |
| 404  | `not_found`        | recurso inexistente                                      |
| 409  | `conflict`         | item de configuração em uso                              |
| 422  | `unprocessable`    | arquivo de importação/restauração inválido               |

## Bankrolls

```bash
# listar (archived=true|false|all)
curl "http://localhost:4317/api/v1/bankrolls?archived=false"

# criar
curl -X POST http://localhost:4317/api/v1/bankrolls -H "content-type: application/json" -d '{
  "name": "Futebol 2027", "currency": "BRL", "initialBankroll": 5000,
  "startDate": "2027-01-01", "unitMode": "percent", "unitValue": 1, "stakeLimitPct": 5
}'

# editar, arquivar, duplicar, excluir
curl -X PATCH  http://localhost:4317/api/v1/bankrolls/1 -H "content-type: application/json" -d '{"archived": true}'
curl -X POST   http://localhost:4317/api/v1/bankrolls/1/duplicate -H "content-type: application/json" -d '{"name": "Cópia", "withBets": false}'
curl -X DELETE http://localhost:4317/api/v1/bankrolls/1
```

## Apostas

```bash
# simples (Idempotency-Key evita duplicar se a chamada for repetida)
curl -X POST http://localhost:4317/api/v1/bankrolls/1/bets \
  -H "content-type: application/json" -H "Idempotency-Key: pedido-8841" -d '{
  "type": "single", "event": "Flamengo x Grêmio — Mais de 2,5 gols",
  "odds": 1.9, "stake": 100, "status": "pending", "probability": 56,
  "placedAt": "2027-01-10T19:30:00.000Z"
}'

# múltipla: a odd total é o produto das seleções
curl -X POST http://localhost:4317/api/v1/bankrolls/1/bets -H "content-type: application/json" -d '{
  "type": "multiple", "stake": 50,
  "selections": [
    { "event": "Palmeiras x Santos", "market": "1X2", "odds": 1.8, "status": "pending" },
    { "event": "Lakers x Celtics", "market": "Handicap", "odds": 2.1, "status": "pending" }
  ]
}'

# sistema 2/3 (ou "systemLabel": "Trixie" com "systemSizes": [2, 3])
curl -X POST http://localhost:4317/api/v1/bankrolls/1/bets -H "content-type: application/json" -d '{
  "type": "system", "stake": 30, "systemSizes": [2],
  "selections": [
    { "event": "A x B", "odds": 1.8, "status": "won" },
    { "event": "C x D", "odds": 2.0, "status": "lost" },
    { "event": "E x F", "odds": 1.5, "status": "won" }
  ]
}'

# liquidar, editar, duplicar, remover
curl -X PATCH  http://localhost:4317/api/v1/bets/42 -H "content-type: application/json" -d '{"status": "won"}'
curl -X PATCH  http://localhost:4317/api/v1/bets/42 -H "content-type: application/json" -d '{"status": "cashout", "cashoutValue": 140}'
curl -X POST   http://localhost:4317/api/v1/bets/42/duplicate -H "content-type: application/json" -d '{}'
curl -X DELETE http://localhost:4317/api/v1/bets/42

# em massa: action = create | update | settle | delete
curl -X POST http://localhost:4317/api/v1/bets/bulk -H "content-type: application/json" -d '{"action": "settle", "ids": [10, 11, 12], "status": "lost"}'
```

### Listagem, filtros e paginação

`GET /bankrolls/:id/bets` devolve `{ data, total, page, limit, months }` (`months` traz o total de cada mês da página). Parâmetros: `page`, `limit` (padrão 50), `sort`, `order`, e os filtros, que valem também para `/stats`, `/equity-curve`, `/calendar`, `/export` e `/analyzer`:

`status`, `type`, `sportId`, `competitionId`, `bookmakerId`, `tipsterId`, `categoryId`, `betTypeId`, `methodId`, `from`, `to`, `eventFrom`, `eventTo`, `day`, `oddsMin`, `oddsMax`, `stakeMin`, `stakeMax`, `evMin`, `evMax`, `live`, `freeBet`, `search`. Valores múltiplos separados por vírgula (`status=won,half_won`).

```bash
curl "http://localhost:4317/api/v1/bankrolls/1/bets?status=pending&page=1&limit=50"
curl "http://localhost:4317/api/v1/bankrolls/1/stats?from=2026-01-01&to=2026-12-31&bookmakerId=2"
curl "http://localhost:4317/api/v1/bankrolls/1/equity-curve?points=300"
curl "http://localhost:4317/api/v1/bankrolls/1/calendar?month=2026-12"
```

## Depósitos e retiradas

```bash
curl -X POST http://localhost:4317/api/v1/bankrolls/1/transactions -H "content-type: application/json" -d '{"type": "deposit", "amount": 500, "note": "Aporte"}'
curl http://localhost:4317/api/v1/bankrolls/1/transactions
```

Entram no capital atual e no TWR; não entram em lucro nem ROI.

## Importar e exportar

```bash
curl -o apostas.csv  "http://localhost:4317/api/v1/bankrolls/1/export?format=csv"
curl -o apostas.xlsx "http://localhost:4317/api/v1/bankrolls/1/export?format=xlsx"

# importar: primeiro "dryRun": true para ver a prévia e os erros por linha
curl -X POST http://localhost:4317/api/v1/bankrolls/1/import -H "content-type: application/json" -d '{
  "format": "csv", "content": "data;evento;odd;valor;status\n2027-01-10;A x B;1,9;100;ganha",
  "mapping": { "placedAt": "data", "event": "evento", "odds": "odd", "stake": "valor", "status": "status" },
  "dryRun": true
}'
```

## Analyzer, Optimizer, calculadoras

```bash
# dimension: all | period | sport | competition | tipster | bookmaker | category | betType | market | method | bankroll
curl "http://localhost:4317/api/v1/analyzer?bankrollId=1&dimension=sport&from=2026-01-01"
curl "http://localhost:4317/api/v1/analyzer?balanceSheetId=1"

curl -X POST http://localhost:4317/api/v1/optimizer/simulate -H "content-type: application/json" -d '{
  "source": { "kind": "random", "bets": 500, "odds": 1.9, "winRate": 0.55, "currency": "BRL" },
  "initialBankroll": 1000, "stakeMode": "fixed", "baseStake": 10,
  "onLoss": { "op": "mul", "value": 2, "base": "last" }, "resetOnWin": true,
  "simulations": 200, "seed": 42
}'
# fonte bankroll: "source": { "kind": "bankroll", "bankrollId": 1, "bets": 500 }

curl http://localhost:4317/api/v1/calculators
curl -X POST http://localhost:4317/api/v1/calculators/dutching -H "content-type: application/json" -d '{"total": 100, "odds": [2, 4]}'
# {"name":"dutching","input":{...},"result":{"stakes":[66.67,33.33],"return":133.33,"profit":33.33,"roi":0.333333,"impliedProbability":0.75}}
```

Calculadoras: `dutching`, `surebet`, `bet-distribution`, `hedge`, `implied-probability`, `target-profit`, `roi`, `stake-percent`, `payout`, `kelly`, `odds-converter`.

## Configuração (casas, tipsters, categorias…)

Recursos: `sports`, `competitions`, `bookmakers`, `tipsters`, `categories`, `bet-types`, `methods`.

```bash
curl http://localhost:4317/api/v1/bookmakers
curl -X POST http://localhost:4317/api/v1/bookmakers -H "content-type: application/json" -d '{"name": "Casa X", "commission": 2, "color": "#3b82f6"}'

# item em uso responde 409; escolha reatribuir ou forçar
curl -X DELETE "http://localhost:4317/api/v1/bookmakers/3?reassignTo=1"
curl -X DELETE "http://localhost:4317/api/v1/bookmakers/3?force=true"
```

## Balanços e valores progressivos

```bash
curl -X POST http://localhost:4317/api/v1/balancesheets -H "content-type: application/json" -d '{
  "name": "Tudo", "bankrollIds": [1, 2], "baseCurrency": "BRL", "rates": { "EUR": 6.1 }
}'
curl http://localhost:4317/api/v1/balancesheets/1/stats

curl -X POST http://localhost:4317/api/v1/risings -H "content-type: application/json" -d '{
  "name": "Alavancagem", "currency": "BRL", "initialStake": 100,
  "steps": [{ "odds": 1.52 }, { "odds": 1.6 }, { "odds": 1.45 }]
}'
curl -X POST http://localhost:4317/api/v1/risings/1/restart -H "content-type: application/json" -d '{}'
```

## Webhooks

```bash
curl -X POST http://localhost:4317/api/v1/webhooks -H "content-type: application/json" -d '{"url": "http://localhost:8080/hook", "events": ["bet.created", "bet.settled"]}'
curl -X POST http://localhost:4317/api/v1/webhooks/1/test -H "content-type: application/json" -d '{}'
curl http://localhost:4317/api/v1/webhooks/1/deliveries
```

Cada entrega é um POST com `X-StakeForge-Event`, `X-StakeForge-Attempt` e `X-StakeForge-Signature` (`sha256=` + HMAC-SHA256 do corpo com o segredo do webhook, em hexadecimal). Até 3 tentativas com backoff. Verificação em Node:

```js
import { createHmac, timingSafeEqual } from 'node:crypto';
const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
const ok = timingSafeEqual(
  Buffer.from(expected),
  Buffer.from(req.headers['x-stakeforge-signature']),
);
```

Eventos: `bet.created`, `bet.updated`, `bet.settled`, `bet.deleted`, `bankroll.updated` (também em `GET /webhooks`, campo `events`).

## Backup e restauração

```bash
curl -o backup.json http://localhost:4317/api/v1/backup
curl -o stakeforge.db http://localhost:4317/api/v1/backup/db
curl -X POST http://localhost:4317/api/v1/restore -H "content-type: application/json" --data-binary @backup.json
curl -X POST http://localhost:4317/api/v1/restore/db -H "content-type: application/octet-stream" --data-binary @stakeforge.db
curl -X POST http://localhost:4317/api/v1/data/wipe -H "content-type: application/json" -d '{"confirm": "APAGAR TUDO"}'
```

## Cliente TypeScript

`packages/client` embrulha todos os endpoints com tipos:

```ts
import { StakeForgeClient, StakeForgeError } from '@stakeforge/client';

const sf = new StakeForgeClient({ baseUrl: 'http://localhost:4317', apiKey: process.env.SF_KEY });

const { data: bankrolls } = await sf.bankrolls.list('false');
const bet = await sf.bets.create(
  bankrolls[0].id,
  { type: 'single', event: 'A x B', odds: 1.9, stake: 100 },
  'pedido-8841',
);
await sf.bets.settle(bet.id, 'won');
const stats = await sf.bankrolls.stats(bankrolls[0].id, { from: '2027-01-01' });
console.log(stats.roi, stats.hitRate);

try {
  await sf.bankrolls.get(999);
} catch (e) {
  if (e instanceof StakeForgeError) console.error(e.status, e.code, e.message);
}
```
