// Formas no singular (_one). Em pt-BR o Intl trata 0 como singular; _zero devolve o plural.
// Nos demais casos o texto no plural é a própria chave.
export const ptBR: Record<string, string> = {
  '{{count}} apostas importadas._one': '{{count}} aposta importada.',
  '{{count}} linhas ignoradas._one': '{{count}} linha ignorada.',
  'Importar {{count}} apostas_one': 'Importar {{count}} aposta',
  '{{count}} apostas atualizadas._one': '{{count}} aposta atualizada.',
  '{{count}} apostas removidas._one': '{{count}} aposta removida.',
  '{{count}} apostas serão apagadas. Não dá para desfazer._one':
    '{{count}} aposta será apagada. Não dá para desfazer.',
  'Remover {{count}} apostas_one': 'Remover {{count}} aposta',
  'Só os campos preenchidos são alterados nas {{count}} apostas selecionadas._one':
    'Só os campos preenchidos são alterados na aposta selecionada.',
  '{{count}} apostas em pendente_one': '{{count}} aposta em pendente',
  '{{count}} pendentes_one': '{{count}} pendente',
  '{{count}} selecionadas_one': '{{count}} selecionada',
  '{{count}} combinações · {{stake}} por combinação_one':
    '{{count}} combinação · {{stake}} por combinação',
  '{{b}} bankrolls e {{count}} apostas neste banco local._one':
    '{{b}} bankrolls e {{count}} aposta neste banco local.',
  '{{from}}–{{to}} de {{total}} apostas_one': '{{from}}–{{to}} de {{total}} aposta',
  '{{count}} apostas importadas._zero': '{{count}} apostas importadas.',
  '{{count}} linhas ignoradas._zero': '{{count}} linhas ignoradas.',
  'Importar {{count}} apostas_zero': 'Importar {{count}} apostas',
  '{{count}} apostas atualizadas._zero': '{{count}} apostas atualizadas.',
  '{{count}} apostas removidas._zero': '{{count}} apostas removidas.',
  'Remover {{count}} apostas_zero': 'Remover {{count}} apostas',
  '{{count}} apostas em pendente_zero': '{{count}} apostas em pendente',
  '{{count}} pendentes_zero': '{{count}} pendentes',
  '{{count}} selecionadas_zero': '{{count}} selecionadas',
  '{{from}}–{{to}} de {{total}} apostas_zero': '{{from}}–{{to}} de {{total}} apostas',
  '{{count}} apostas serão apagadas. Não dá para desfazer._zero':
    '{{count}} apostas serão apagadas. Não dá para desfazer.',
  'Só os campos preenchidos são alterados nas {{count}} apostas selecionadas._zero':
    'Só os campos preenchidos são alterados nas {{count}} apostas selecionadas.',
  '{{count}} combinações · {{stake}} por combinação_zero':
    '{{count}} combinações · {{stake}} por combinação',
  '{{b}} bankrolls e {{count}} apostas neste banco local._zero':
    '{{b}} bankrolls e {{count}} apostas neste banco local.',
};
