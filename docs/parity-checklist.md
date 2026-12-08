# Checklist de paridade funcional

Comparação tela a tela com o Bet-Analytix (referência funcional), consultado **somente em modo leitura**: navegar, abrir menus e ler. Nada foi salvo, editado ou excluído lá.

Legenda: ✅ equivalente ou melhor · ➕ além do original · ⛔ fora do escopo por regra do projeto · ⚠️ diferença com justificativa.

## Layout geral

| Item                                               | Status | Observação                                                                                                  |
| -------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------- |
| Sidebar GESTÃO / FERRAMENTAS / rodapé              | ✅     | Bankrolls, Optimizer, Balanços, Configuração ▸; Valores progressivos, Calculadoras; Configurações no rodapé |
| Bankroll visitado fixado com Analyzer abaixo       | ✅     | Persiste entre telas e recargas                                                                             |
| Sidebar colapsável e responsiva                    | ✅     | Drawer no mobile                                                                                            |
| Seção COMUNIDADE (Últimas atividades, Seguimentos) | ⛔     | Regra 2: sem comunidade                                                                                     |
| Perfil / Premium no rodapé                         | ⛔     | Regra 2: sem conta nem assinatura                                                                           |
| Tema escuro e claro                                | ✅➕   | Original só escuro                                                                                          |
| Skeletons, toasts, 404, atalhos de teclado         | ✅➕   | Original usa spinner                                                                                        |

## Bankrolls

| Item                                                                              | Status | Observação |
| --------------------------------------------------------------------------------- | ------ | ---------- |
| Cards com ROI, Progressão, menu                                                   | ✅     |            |
| "X apostas em pendente" abre detalhe filtrado                                     | ✅     |            |
| Card "Adicionar bankroll", seção Arquivados                                       | ✅     |            |
| CRUD: moeda por bankroll, banca, data, descrição, unidade fixa/%, limite de stake | ✅     |            |
| Duplicar, arquivar, excluir com confirmação                                       | ✅     |            |

## Detalhe do bankroll

| Item                                                             | Status | Observação                                                                                                                    |
| ---------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Menus Bankroll ▾ e Ferramentas ▾ completos                       | ✅     | Editar, transações, formulário padrão, limite, colunas; exportar Excel/CSV/PNG, copiar, importar, Analyzer, duplicar, excluir |
| 4 KPIs                                                           | ✅     |                                                                                                                               |
| Gráfico de área com período                                      | ✅➕   | Alterna Lucro/Capital                                                                                                         |
| Lista por mês com total, 50/página, paginação topo e rodapé      | ✅     |                                                                                                                               |
| Menu da linha: editar, massa, duplicar, liquidar rápido, remover | ✅     |                                                                                                                               |
| Drawers Estatísticas ("Mostrar o total"), Filtros, Calendário    | ✅     | Filtros afetam lista, KPIs, gráfico, estatísticas                                                                             |
| Importação com mapeamento e prévia                               | ✅     | CSV e XLSX                                                                                                                    |

## Modal de aposta

| Item                                        | Status | Observação                     |
| ------------------------------------------- | ------ | ------------------------------ |
| Simples / Múltipla / Sistema                | ✅     | Sistemas k/n + Trixie…Lucky 63 |
| Campos calculados ao vivo, Unidades ↔ Stake | ✅     | Mesmo motor do servidor        |
| "Mais detalhes" / "Mais opções"             | ✅     |                                |
| "Criar novo" inline nos selects             | ✅     |                                |

## Analyzer

| Item                                          | Status | Observação                                                                                                             |
| --------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| Abas por dimensão                             | ✅➕   | Original: Geral, Período, Esporte, Casa, Tipster, Categoria, Competição, Tipo. StakeForge também tem Mercado e Apostas |
| Distribuição dos estados (donut)              | ✅     |                                                                                                                        |
| Valor total/médio por estado                  | ✅     | Tabela por status                                                                                                      |
| Fator de lucro (lucro e perda brutos)         | ✅     |                                                                                                                        |
| Relação valor/lucro                           | ✅     | KPI                                                                                                                    |
| Estatísticas por faixa de valor / odd / EV    | ✅     | Faixas `[min, max)`                                                                                                    |
| Soma por status = total; taxa de acerto única | ✅     | Corrige inconsistência do original (decisions.md §1)                                                                   |
| Heading "undefined"                           | ✅     | Corrigido                                                                                                              |
| Tabelas ordenáveis e exportáveis CSV          | ✅➕   |                                                                                                                        |

## Optimizer

| Item                                                            | Status | Observação                    |
| --------------------------------------------------------------- | ------ | ----------------------------- |
| Fontes Bankroll e Aleatório                                     | ✅     |                               |
| Exemplos Martingale, D'Alembert, Custom %                       | ✅➕   | Também Flat e Kelly           |
| Regras após vitória/derrota (× / +, último/base, voltar à base) | ✅     |                               |
| Monte Carlo, semente, stake mín./máx., parar na quebra          | ➕     |                               |
| Moeda do bankroll de origem                                     | ✅     | Corrige o original (USD fixo) |

## Balanços

| Item                                    | Status | Observação                  |
| --------------------------------------- | ------ | --------------------------- |
| CRUD com seleção de bankrolls           | ✅     |                             |
| KPIs, gráfico, tabela por bankroll      | ✅     |                             |
| Moedas mistas: taxa manual ou por moeda | ✅     | Original soma sem converter |

## Configuração

| Item                                                                                     | Status | Observação                     |
| ---------------------------------------------------------------------------------------- | ------ | ------------------------------ |
| Casas (nome, comissão, cor), Tipsters, Categorias, Competições, Tipos, Esportes, Métodos | ✅     |                                |
| Proteção de item em uso (reatribuir/forçar)                                              | ✅     |                                |
| "Configuração das comissões"                                                             | ✅     | Comissão por casa e por aposta |

## Ferramentas

| Item                                                             | Status | Observação                                                                                                          |
| ---------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------- |
| Valores progressivos: CRUD, exemplo, status por passo, reiniciar | ✅     | Exemplo consistente (ganho = valor × odd)                                                                           |
| 9 calculadoras do original                                       | ✅     | Dutching, Surebet, Distribuição, Cobertura ao vivo, Probabilidades, Lucros a adquirir, ROI, Valor % do capital, RTP |
| Kelly e conversor de odds                                        | ➕     |                                                                                                                     |
| Resultado ao vivo com valores iniciais                           | ✅     | Original sem saída visível                                                                                          |

## Configurações

| Item                                                     | Status | Observação |
| -------------------------------------------------------- | ------ | ---------- |
| Idioma, fuso, formato de odds, moeda, tema, data/número  | ✅     |            |
| Minha conta, senha, assinatura, logout                   | ⛔     | Regra 2    |
| Chaves de API, webhooks, backup/restauração, apagar tudo | ➕     |            |

## Fora do escopo

/activities, /following/*, /premium, login/cadastro, tutoriais em vídeo: excluídos pela regra 2 (sem conta, sem comunidade, sem assinatura, sem serviço online).
