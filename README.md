# StakeForge

Gestão e análise de apostas esportivas, 100 % local: bankrolls, apostas (simples, múltiplas e sistemas), estatísticas, Analyzer, Optimizer, balanços, valores progressivos, calculadoras e uma API REST para integrar com outros sistemas.

Sem login, sem conta, sem assinatura, sem anúncios e sem nenhum serviço online: os dados ficam em um arquivo SQLite na sua máquina (`./data/stakeforge.db`).

## Requisitos

- Node.js 20 ou mais recente (Windows, macOS ou Linux)

## Começar

```bash
npm install
npm run seed:demo   # opcional: 2 bankrolls e ~2000 apostas de exemplo
npm start           # compila e abre em http://localhost:4317
```

| Comando              | O que faz                                                                      |
| -------------------- | ------------------------------------------------------------------------------ |
| `npm start`          | Compila tudo e serve interface + API em uma porta só (http://localhost:4317)   |
| `npm run serve`      | Sobe o que já está compilado, sem recompilar                                   |
| `npm run dev`        | Desenvolvimento: API em :4317 e interface com recarga em http://localhost:5173 |
| `npm run seed:demo`  | Substitui os dados por uma base de demonstração                                |
| `npm run seed:reset` | Esvazia o banco (mantém só os esportes padrão)                                 |
| `npm test`           | ESLint + Prettier + TypeScript + testes do core + testes da API                |
| `npm run test:e2e`   | Testes ponta a ponta (Playwright) em banco próprio (`data/e2e.db`)             |
| `npm run format`     | Formata o código com Prettier                                                  |

Na primeira vez, os testes ponta a ponta pedem o navegador: `npx playwright install chromium`.

## Configuração (`.env`)

Copie `.env.example` para `.env` se quiser mudar algo. Tudo é opcional.

| Variável             | Padrão               | Para que serve                                                                       |
| -------------------- | -------------------- | ------------------------------------------------------------------------------------ |
| `PORT`               | `4317`               | Porta do servidor                                                                    |
| `HOST`               | `127.0.0.1`          | Use `0.0.0.0` para aceitar conexões de outras máquinas (exige chave de API)          |
| `DB_PATH`            | `data/stakeforge.db` | Arquivo do banco                                                                     |
| `CORS_ORIGINS`       | vazio (desligado)    | Origens liberadas para chamadas de navegador, separadas por vírgula                  |
| `WEBHOOK_BACKOFF_MS` | `1000`               | Espera base entre tentativas de webhook                                              |
| `WEBHOOK_TIMEOUT_MS` | `5000`               | Tempo limite de cada entrega                                                         |
| `TRUST_NETWORK`      | `false`              | `true` dispensa a chave fora de localhost (só para contêiner publicado em 127.0.0.1) |
| `LOG`                | `false`              | `true` liga o log de requisições                                                     |

## Docker (opcional)

```bash
docker compose up --build
```

Abre em http://localhost:4317; os dados ficam no volume `./data`.

## Telas

- **Bankrolls:** cards com ROI e progressão, arquivar, duplicar, excluir.
- **Detalhe do bankroll:** KPIs, gráfico de lucro/capital, apostas agrupadas por mês, liquidar rápido na linha, edição em massa, filtros, estatísticas, calendário, depósitos e retiradas, importar/exportar CSV e Excel, exportar imagem.
- **Analyzer:** KPIs e tabelas por status, formato, faixas de valor/odd/EV, período, esporte, competição, tipster, casa, categoria, tipo e mercado. Tabelas ordenáveis e exportáveis.
- **Optimizer:** simulação Monte Carlo de estratégias de stake (Flat, Martingale, D'Alembert, Custom %, Kelly), com semente para reproduzir.
- **Balanços:** consolida vários bankrolls, com conversão manual de moedas.
- **Configuração:** casas, tipsters, categorias, competições, tipos de aposta, esportes e métodos.
- **Valores progressivos** e **Calculadoras** (dutching, surebet, distribuição, cobertura ao vivo, probabilidades, lucro desejado, ROI, valor %, payout, Kelly, conversor de odds).
- **Configurações:** idioma (PT-BR/EN), fuso, formato de odds, moeda, tema, chaves de API, webhooks, backup e restauração.

Atalhos no detalhe do bankroll: `N` nova aposta, `F` filtros, `E` estatísticas, `C` calendário.

## API

- Base: `http://localhost:4317/api/v1`
- Swagger: `http://localhost:4317/api/docs` · OpenAPI: `http://localhost:4317/api/openapi.json`
- Da própria máquina não precisa de chave; de fora, `X-API-Key` (crie em Configurações).
- Exemplos com `curl` e o cliente TypeScript (`packages/client`): [docs/api-examples.md](docs/api-examples.md)

## Backup

Em Configurações → Dados e backup: baixar/restaurar em JSON ou o próprio arquivo `.db`. Também basta copiar `data/stakeforge.db` com o servidor parado.

## Estrutura

```
packages/core     motor de cálculo puro (todas as fórmulas, sem I/O)
packages/client   cliente TypeScript da API
apps/api          Fastify + SQLite (Drizzle) + OpenAPI; serve a interface em produção
apps/web          React + Vite + Tailwind
e2e               testes Playwright
docs              fórmulas, decisões, exemplos da API, checklist de paridade, telas
```

## Documentação

- [docs/formulas.md](docs/formulas.md): cada fórmula, como é calculada
- [docs/decisions.md](docs/decisions.md): decisões e correções em relação à referência
- [docs/api-examples.md](docs/api-examples.md): exemplos da API
- [docs/parity-checklist.md](docs/parity-checklist.md): paridade funcional tela a tela
- [docs/screenshots/](docs/screenshots/): capturas de todas as telas nos dois temas
