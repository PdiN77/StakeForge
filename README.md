# StakeForge

Gestão e análise de apostas esportivas, 100 % local: bankrolls, apostas (simples, múltiplas e sistemas), estatísticas, Analyzer, Optimizer, balanços, valores progressivos, calculadoras e uma API REST para integrar com outros sistemas.

Sem login, sem conta, sem assinatura, sem anúncios e sem nenhum serviço online: os dados ficam em um arquivo SQLite na sua máquina (`./data/stakeforge.db`).

## Como rodar

Baixe ou clone o repositório. Na pasta do projeto, com Node.js 22 ou 24:

```bash
npm ci --omit=dev
npm start
```

Abra [localhost:4317](http://localhost:4317). Esta versão já vem compilada; não é necessário rodar um build. A porta e o caminho do banco podem ser alterados com `PORT` e `DB_PATH` no ambiente ou em um arquivo `.env`.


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
- Exemplos com `curl` e o cliente TypeScript

## Backup

Em Configurações → Dados e backup: baixar/restaurar em JSON ou o próprio arquivo `.db`. Também basta copiar `data/stakeforge.db` com o servidor parado.
