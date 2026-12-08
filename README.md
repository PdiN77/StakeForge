# StakeForge

Aplicativo local para registrar apostas esportivas, acompanhar o desempenho de bankrolls e simular estratégias. Inclui balanços, valores progressivos, calculadoras e importação e exportação de dados.

Os dados ficam em `data/stakeforge.db` (SQLite) por padrão. Não é preciso criar uma conta.

## Instalação

Use Node.js 22 ou 24 com npm.

```bash
npm ci
npm start
```

Abra [localhost:4317](http://localhost:4317). Para mudar a porta ou o caminho do banco, copie [`.env.example`](.env.example) para `.env` e ajuste os valores. Para salvar uma cópia dos seus dados, use **Configurações → Dados e backup**.

Também é possível iniciar com `docker compose up --build`. Nesse caso, a porta continua acessível apenas pela própria máquina e os dados ficam em `./data`.

## Desenvolvimento

| Pasta             | Responsabilidade                          |
| ----------------- | ----------------------------------------- |
| `apps/web`        | Interface React                           |
| `apps/api`        | API Fastify, banco SQLite e migrações     |
| `packages/core`   | Cálculos e regras dos bankrolls e apostas |
| `packages/client` | Cliente TypeScript da API                 |
| `e2e`             | Testes de ponta a ponta                   |

- `npm run dev`: inicia a API e o Vite com recarga automática em [localhost:5173](http://localhost:5173).
- `npm run build && npm test`: compila, confere lint, formatação e tipos e roda os testes do core e da API.
- `npx playwright install chromium` e `npm run test:e2e`: executam os testes no navegador usando um banco separado. As capturas ficam em `test-results/screenshots/`, fora do Git.

## Documentação

- [Fórmulas e regras de cálculo](docs/formulas.md)
- [Exemplos de uso da API](docs/api-examples.md)
- [Swagger local](http://localhost:4317/api/docs)
