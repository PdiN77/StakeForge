import ExcelJS from 'exceljs';

/** Parser de CSV (RFC 4180): aspas, quebras de linha em campo, separador , ; ou tab detectado. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.slice(0, src.search(/\r?\n/) === -1 ? src.length : src.search(/\r?\n/));
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const delimiter = count(';') > count(',') ? ';' : count('\t') > count(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

export function toCsv(rows: (string | number | boolean | null | undefined)[][]): string {
  const esc = (v: string | number | boolean | null | undefined): string => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}

export async function parseXlsx(buffer: Buffer): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (r) => {
    const out: string[] = [];
    for (let c = 1; c <= ws.columnCount; c++) {
      const v = r.getCell(c).value;
      if (v === null || v === undefined) out.push('');
      else if (v instanceof Date) out.push(v.toISOString());
      else if (typeof v === 'object' && 'result' in v) out.push(String(v.result ?? ''));
      else if (typeof v === 'object' && 'text' in v) out.push(String(v.text));
      else if (typeof v === 'object' && 'richText' in v)
        out.push(v.richText.map((t) => t.text).join(''));
      else out.push(String(v));
    }
    rows.push(out);
  });
  return rows;
}

export async function toXlsx(
  sheet: string,
  rows: (string | number | boolean | null)[][],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'StakeForge';
  const ws = wb.addWorksheet(sheet);
  ws.addRows(rows);
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.columns.forEach((col, i) => {
    const width = Math.max(...rows.slice(0, 200).map((r) => String(r[i] ?? '').length), 8);
    col.width = Math.min(width + 2, 50);
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Número em qualquer formato comum: "1.234,56", "1,234.56", "1234,56", "R$ 10,00", "25%". */
export function parseNumber(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  let s = String(raw)
    .trim()
    .replace(/[^\d,.\-+]/g, '');
  if (s === '' || s === '-' || s === '+') return null;
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma !== -1 && dot !== -1) {
    s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (comma !== -1) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export type DateOrder = 'auto' | 'dmy' | 'mdy' | 'iso';

/** Data em ISO, dd/MM/yyyy[ HH:mm] ou MM/dd/yyyy[ HH:mm]. Horário local é interpretado no offset informado (minutos). */
export function parseDate(
  raw: string | undefined | null,
  order: DateOrder = 'auto',
  offsetMinutes = 0,
): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (s === '') return null;
  const m = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
    s,
  );
  if (m && !/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    let y: number;
    let mo: number;
    let d: number;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const c = Number(m[3]);
    if (m[1]!.length === 4) [y, mo, d] = [a, b, c];
    else if (order === 'mdy' || (order === 'auto' && b > 12 && a <= 12)) [mo, d, y] = [a, b, c];
    else [d, mo, y] = [a, b, c];
    if (y < 100) y += 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const t =
      Date.UTC(y, mo - 1, d, Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)) -
      offsetMinutes * 60_000;
    return new Date(t).toISOString();
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const STATUS_WORDS: Record<string, string[]> = {
  pending: ['pendente', 'pending', 'aberta', 'open', 'em curso'],
  won: ['ganha', 'ganhou', 'won', 'win', 'green', 'vitoria', 'w'],
  lost: ['perdida', 'perdeu', 'lost', 'loss', 'lose', 'red', 'derrota', 'l'],
  void: ['reembolsada', 'reembolso', 'void', 'push', 'anulada', 'devolvida', 'refund', 'refunded'],
  half_won: ['meio ganha', 'meia ganha', 'half won', 'half win', 'meio green', 'half_won'],
  half_lost: ['meio perdida', 'meia perdida', 'half lost', 'half loss', 'meio red', 'half_lost'],
  cashout: ['cashout', 'cash out', 'cashout+', 'cashout-', 'encerrada'],
  cancelled: ['cancelada', 'cancelado', 'cancelled', 'canceled'],
};

export function parseStatus(raw: string | undefined | null): string | null {
  const s = norm(String(raw ?? ''));
  if (s === '') return 'pending';
  for (const [status, words] of Object.entries(STATUS_WORDS))
    if (words.map(norm).includes(s)) return status;
  return null;
}

export function parseType(raw: string | undefined | null): 'single' | 'multiple' | 'system' {
  const s = norm(String(raw ?? ''));
  if (['multipla', 'multiple', 'combinada', 'acumulada', 'parlay', 'accumulator'].includes(s))
    return 'multiple';
  if (['sistema', 'system'].includes(s)) return 'system';
  return 'single';
}

export function parseBool(raw: string | undefined | null): boolean {
  return ['1', 'true', 'sim', 'yes', 's', 'y', 'x', 'verdadeiro'].includes(norm(String(raw ?? '')));
}

/** Campos de aposta importáveis, com rótulo de exportação e sinônimos de cabeçalho. */
export const IMPORT_FIELDS = [
  {
    field: 'placedAt',
    label: 'Data da aposta',
    words: ['data da aposta', 'data', 'date', 'bet date', 'placed at', 'placedat'],
  },
  {
    field: 'eventAt',
    label: 'Data do evento',
    words: ['data do evento', 'event date', 'eventat', 'kickoff'],
  },
  {
    field: 'event',
    label: 'Evento',
    words: ['evento', 'event', 'jogo', 'partida', 'match', 'descricao', 'description', 'aposta'],
  },
  {
    field: 'type',
    label: 'Formato',
    words: ['formato', 'tipo de bilhete', 'format', 'bet format'],
  },
  {
    field: 'status',
    label: 'Status',
    words: ['status', 'resultado', 'result', 'estado', 'situacao'],
  },
  { field: 'odds', label: 'Odd', words: ['odd', 'odds', 'cotacao', 'cota', 'price'] },
  {
    field: 'stake',
    label: 'Valor apostado',
    words: ['valor apostado', 'valor', 'stake', 'aposta valor', 'montante', 'amount'],
  },
  { field: 'sport', label: 'Esporte', words: ['esporte', 'sport', 'desporto', 'modalidade'] },
  {
    field: 'competition',
    label: 'Competição',
    words: ['competicao', 'competition', 'liga', 'league', 'campeonato', 'torneio'],
  },
  {
    field: 'bookmaker',
    label: 'Casa de aposta',
    words: ['casa de aposta', 'casa de apostas', 'casa', 'bookmaker', 'bookie', 'sportsbook'],
  },
  { field: 'tipster', label: 'Tipster', words: ['tipster'] },
  { field: 'category', label: 'Categoria', words: ['categoria', 'categorias', 'category', 'tag'] },
  {
    field: 'betType',
    label: 'Tipo de aposta',
    words: ['tipo de aposta', 'mercado', 'market', 'bet type', 'tipo'],
  },
  { field: 'method', label: 'Método', words: ['metodo', 'method', 'estrategia', 'strategy'] },
  {
    field: 'closingOdds',
    label: 'Odd de fechamento',
    words: ['odd de fechamento', 'closing odds', 'closing odd', 'closing', 'fechamento'],
  },
  { field: 'commission', label: 'Comissão %', words: ['comissao', 'commission', 'comissao %'] },
  {
    field: 'cashoutValue',
    label: 'Valor do cashout',
    words: ['valor do cashout', 'cashout value', 'cashout'],
  },
  {
    field: 'probability',
    label: 'Probabilidade %',
    words: ['probabilidade', 'probability', 'probabilidade %', 'prob'],
  },
  {
    field: 'freeBet',
    label: 'Aposta grátis',
    words: ['aposta gratis', 'aposta gratuita', 'free bet', 'freebet'],
  },
  { field: 'live', label: 'Ao vivo', words: ['ao vivo', 'live', 'in play', 'inplay'] },
  {
    field: 'comment',
    label: 'Comentário',
    words: ['comentario', 'comment', 'nota', 'notas', 'notes', 'obs', 'observacao'],
  },
  { field: 'selections', label: 'Seleções', words: ['selecoes', 'selections'] },
  { field: 'system', label: 'Sistema', words: ['sistema', 'system'] },
  { field: 'side', label: 'Lado', words: ['lado', 'side'] },
  {
    field: 'commissionAmount',
    label: 'Comissão fixa',
    words: ['comissao fixa', 'fixed commission'],
  },
  {
    field: 'commissionBasis',
    label: 'Base da comissão',
    words: ['base da comissao', 'commission basis'],
  },
  { field: 'winBonus', label: 'Bónus de ganho', words: ['bonus de ganho', 'win bonus'] },
  { field: 'eachWayReturn', label: 'Each-Way', words: ['each way', 'each way return'] },
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number]['field'];
export const REQUIRED_IMPORT_FIELDS: ImportField[] = ['odds', 'stake'];

/** Sugere o mapeamento campo → cabeçalho a partir dos sinônimos. */
export function suggestMapping(headers: string[]): Partial<Record<ImportField, string>> {
  const out: Partial<Record<ImportField, string>> = {};
  const used = new Set<string>();
  const normalized = headers.map((h) => ({ raw: h, n: norm(h) }));
  for (let pass = 0; pass < 2; pass++) {
    for (const f of IMPORT_FIELDS) {
      if (out[f.field]) continue;
      const hit = normalized.find(
        (h) =>
          !used.has(h.raw) &&
          (pass === 0 ? norm(f.label) === h.n : (f.words as readonly string[]).includes(h.n)),
      );
      if (hit) {
        out[f.field] = hit.raw;
        used.add(hit.raw);
      }
    }
  }
  return out;
}
