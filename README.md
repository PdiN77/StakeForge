# StakeForge

Aplicativo local para gerenciar bankrolls e apostas, acompanhar resultados e simular estratégias.

Com Node.js 22 ou 24:

```bash
npm ci --omit=dev
npm start
```

Abra [localhost:4317](http://localhost:4317). O banco SQLite fica em `data/stakeforge.db`. Para trocar a porta ou o local do banco, defina `PORT` ou `DB_PATH` no ambiente ou em um arquivo `.env` na pasta do projeto.

Esta é a distribuição de produção. A interface e o servidor já vêm compilados; não é preciso rodar um build.
