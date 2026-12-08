# StakeForge

O StakeForge organiza seu histórico de apostas esportivas em um só lugar. Você pode separar estratégias por bankroll, registrar apostas e acompanhar o desempenho sem depender de planilhas ou de uma conta online.

## O que dá para fazer

- **Gerenciar bankrolls:** acompanhe capital, lucro e ROI de cada banca ou reúna várias em um balanço.
- **Registrar apostas:** adicione e edite apostas simples, múltiplas e de sistema. Registre os resultados para manter o histórico atualizado.
- **Analisar resultados:** filtre as apostas e compare o desempenho por período, esporte, competição, casa de apostas e outros critérios.
- **Simular estratégias:** use o Optimizer para testar estratégias de valor apostado sobre o histórico de uma banca ou dados simulados.
- **Planejar valores progressivos:** defina um valor inicial, uma meta e o número de etapas para visualizar a progressão.
- **Importar e exportar dados:** use CSV ou Excel para movimentar o histórico de apostas. O app também oferece calculadoras de odds, retorno e distribuição de valores.

O StakeForge registra e analisa apostas; não envia apostas a casas de apostas. Simulações não garantem resultados futuros.

## Instalar e abrir

Baixe ou clone este repositório. Na pasta do projeto, com Node.js 22 ou 24 instalado, execute:

```bash
npm ci --omit=dev
npm start
```

Abra [http://localhost:4317](http://localhost:4317) no mesmo computador. A interface e o servidor já vêm compilados. O GitHub distribui os arquivos; o aplicativo roda na sua máquina.

## Dados e backup

O banco SQLite fica em `data/stakeforge.db` por padrão. Faça cópias em **Configurações → Dados e backup**. Para mudar a porta ou o caminho do banco, defina `PORT` ou `DB_PATH` no ambiente ou em um arquivo `.env` na pasta do projeto.
