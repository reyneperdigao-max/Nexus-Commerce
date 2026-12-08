import { Product, Sale } from '../types';

export interface ParsedMvLockDevice {
  tempId: string;
  rawLine: string;
  model: string;
  capacity: string;
  color: string;
  imei: string;
  serialNumber: string;
  displayName: string;
  isDuplicate: boolean;
  duplicateReason?: string;
}

const SKIP_BLOCKED_OR_SOLD_REGEX =
  /(?<!des)bloquead[oa]?|\b(?<!un)locked\b|\blost\s*mode\b|\blost\b|\broubad[oa]?\b|\bfurtad[oa]?\b|\bvendid[oa]?\b|\bsold\b|\bindispon[ií]vel\b|\binativ[oa]?\b|\bcancelad[oa]?\b|\besgotad[oa]?\b|\bextraviad[oa]?\b|\bapreendid[oa]?\b/i;

const HEADER_TOKEN_WORDS = new Set([
  'modelo',
  'model',
  'aparelho',
  'dispositivo',
  'device',
  'produto',
  'capacidade',
  'capacity',
  'armazenamento',
  'storage',
  'gb',
  'cor',
  'color',
  'imei',
  'imei1',
  'imei2',
  'serial',
  'serie',
  'série',
  'sn',
  'status',
  'situacao',
  'situação',
  'estado',
  'acoes',
  'ações',
  'actions',
  'valor',
  'preco',
  'preço',
  'custo',
  'cliente',
  'observacao',
  'observação',
]);

const STATUS_ONLY_WORDS =
  /^(dispon[ií]vel|available|ativo|active|desbloquead[oa]|unlocked|liberado|em\s*estoque|ok|livre|pronto|sim|nao|não|ativo\s*no\s*estoque)$/i;

const COLOR_PATTERNS: Array<[RegExp, string]> = [
  [/\btit[aâ]nio\s*natural\b|\bnatural\s*titanium\b/i, 'Titânio Natural'],
  [/\btit[aâ]nio\s*deserto\b|\bdesert\s*titanium\b/i, 'Titânio Deserto'],
  [/\btit[aâ]nio\s*preto\b|\bblack\s*titanium\b/i, 'Titânio Preto'],
  [/\btit[aâ]nio\s*branco\b|\bwhite\s*titanium\b/i, 'Titânio Branco'],
  [/\btit[aâ]nio\s*azul\b|\bblue\s*titanium\b/i, 'Titânio Azul'],
  [/\bspace\s*black\b|\bpreto\s*espacial\b/i, 'Space Black'],
  [/\bspace\s*gr[ae]y\b|\bcinza\s*espacial\b/i, 'Cinza Espacial'],
  [/\bmidnight\b|\bmeia[\s-]*noite\b/i, 'Meia-noite'],
  [/\bstarlight\b|\bestelar\b/i, 'Estelar'],
  [/\bdeep\s*purple\b|\broxo\s*profundo\b/i, 'Roxo Profundo'],
  [/\bsierra\s*blue\b|\bazul\s*sierra\b/i, 'Azul Sierra'],
  [/\bpacific\s*blue\b|\bazul\s*pac[ií]fico\b/i, 'Azul Pacífico'],
  [/\balpine\s*green\b|\bverde\s*alpino\b/i, 'Verde Alpino'],
  [/\bultramarine\b|\bultramarino\b/i, 'Ultramarino'],
  [/\bgraphite\b|\bgrafite\b/i, 'Grafite'],
  [/\bsilver\b|\bprata\b/i, 'Prata'],
  [/\bgold\b|\bdourad[oa]\b/i, 'Dourado'],
  [/\bblack\b|\bpreto\b/i, 'Preto'],
  [/\bwhite\b|\bbranco\b/i, 'Branco'],
  [/\bblue\b|\bazul\b/i, 'Azul'],
  [/\bgreen\b|\bverde\b/i, 'Verde'],
  [/\bpurple\b|\broxo\b|\blavanda\b|\blavender\b/i, 'Roxo'],
  [/\bpink\b|\brosa\b/i, 'Rosa'],
  [/\bred\b|\bvermelho\b|\bproduct\s*red\b/i, 'Vermelho'],
  [/\byellow\b|\bamarelo\b/i, 'Amarelo'],
  [/\bcoral\b/i, 'Coral'],
  [/\borange\b|\blaranja\b/i, 'Laranja'],
  [/\btitanium\b|\btit[aâ]nio\b/i, 'Titânio'],
];

const MODEL_REGEX =
  /\b(iPhone\s*(?:SE(?:\s*(?:\d+(?:ª|a)?\s*Ger(?:ação)?|\d+))?|\d{1,2}\s*(?:Pro\s*Max|Pro|Plus|mini|Max|Air|e)?|X[SR]?\s*Max|X[SR]?|\d{1,2})|iPad\s*(?:Pro|Air|mini)?(?:\s*\d+(?:\.\d+)?)?|Apple\s*Watch\s*(?:Ultra(?:\s*\d+)?|Series\s*\d+|SE)?|Galaxy\s*[A-Z]\d+\s*(?:Ultra|Plus|\+|FE)?)\b/i;

function splitDelimitedLine(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];

  if (trimmed.includes('\t')) {
    return trimmed.split('\t').map((c) => c.trim()).filter(Boolean);
  }
  if (trimmed.includes(';')) {
    return trimmed.split(';').map((c) => c.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  }
  if (trimmed.includes('|')) {
    return trimmed.split('|').map((c) => c.trim()).filter(Boolean);
  }
  if (trimmed.includes(',')) {
    // Simple quote-aware CSV split
    const cols: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) cols.push(current.trim());
    if (cols.length >= 2) return cols.filter(Boolean);
  }

  // Multi-space separation (2+ spaces)
  const spaceCols = trimmed.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
  if (spaceCols.length >= 2) return spaceCols;

  return [trimmed];
}

function normalizeModelCasing(rawModel: string): string {
  const cleaned = rawModel.replace(/\s+/g, ' ').trim();
  return cleaned
    .replace(/\biphone\b/i, 'iPhone')
    .replace(/\bpro\s*max\b/i, 'Pro Max')
    .replace(/\bpro\b/i, 'Pro')
    .replace(/\bplus\b/i, 'Plus')
    .replace(/\bmini\b/i, 'mini')
    .replace(/\bair\b/i, 'Air')
    .replace(/\bmax\b/i, 'Max')
    .replace(/\bse\b/i, 'SE')
    .replace(/\bxr\b/i, 'XR')
    .replace(/\bxs\b/i, 'XS');
}

function extractCapacity(text: string): string {
  const match = text.match(/\b(32|64|128|256|512)\s*GB\b|\b(1|2)\s*TB\b/i);
  if (!match) return '';
  if (match[1]) return `${match[1]}GB`;
  if (match[2]) return `${match[2]}TB`;
  return '';
}

function extractImei(text: string): string {
  // Prefer direct 15-digit IMEI sequence
  const direct = text.match(/\b(\d{15})\b/);
  if (direct) return direct[1];

  // Also accept spaced/hyphenated 15-digit IMEI e.g. "35 678901 234567 8" or "35-678901-234567-8"
  const grouped = text.match(/\b(\d{2}[\s-]?\d{6}[\s-]?\d{6}[\s-]?\d)\b/);
  if (grouped) {
    const digits = grouped[1].replace(/\D/g, '');
    if (digits.length === 15) return digits;
  }

  return '';
}

function extractColor(tokens: string[], fullText: string): string {
  for (const [regex, label] of COLOR_PATTERNS) {
    if (regex.test(fullText)) return label;
  }

  // Fallback: check individual tokens that aren't model/capacity/IMEI/serial/status/number
  for (const token of tokens) {
    const t = token.trim();
    if (!t || t.length < 3 || t.length > 28) continue;
    if (/\d/.test(t)) continue;
    if (MODEL_REGEX.test(t) || STATUS_ONLY_WORDS.test(t)) continue;
    if (HEADER_TOKEN_WORDS.has(t.toLowerCase())) continue;
    if (/^(r\$|brl)$/i.test(t)) continue;
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  return '';
}

function extractSerialNumber(tokens: string[], fullText: string, imei: string): string {
  // Check explicit label first: SN: XXXX / Série: XXXX / Serial: XXXX
  const labeled = fullText.match(/(?:s[eé]rie|serial|s\/n|sn)\s*[:#-]?\s*([A-Z0-9]{8,14})\b/i);
  if (labeled && labeled[1] !== imei) {
    return labeled[1].toUpperCase();
  }

  // Scan tokens for Apple-style 8-12 char alphanumeric serials containing both letters and digits
  const candidates = fullText.match(/\b[A-HJ-NP-Z0-9]{8,14}\b/gi) || [];
  for (const cand of candidates) {
    const upper = cand.toUpperCase();
    if (upper === imei) continue;
    if (/^\d+$/.test(upper)) continue; // pure numbers are IMEI/IDs/prices
    if (/^(?:32|64|128|256|512)GB$|^[12]TB$/i.test(upper)) continue;
    if (!/[A-Z]/.test(upper) || !/\d/.test(upper)) continue; // Apple serials mix letters & numbers
    if (/^IPHONE\d+/i.test(upper)) continue;
    // Avoid matching capacity concatenated with model like 15PROMAX256GB
    if (/(GB|TB|PRO|MAX|PLUS|MINI)$/i.test(upper)) continue;
    return upper;
  }

  // Also check explicit column tokens that look like uppercase serial codes
  for (const tok of tokens) {
    const clean = tok.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (
      clean.length >= 10 &&
      clean.length <= 13 &&
      clean !== imei &&
      /[A-Z]/.test(clean) &&
      /\d/.test(clean) &&
      !/(GB|TB|IPHONE|PROMAX)/i.test(clean)
    ) {
      return clean;
    }
  }

  return '';
}

function isHeaderLine(tokens: string[], fullLine: string): boolean {
  if (extractImei(fullLine)) return false;
  if (MODEL_REGEX.test(fullLine)) return false;

  const lowerTokens = tokens.map((t) =>
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '')
  );
  const headerHits = lowerTokens.filter((t) => HEADER_TOKEN_WORDS.has(t)).length;
  return headerHits >= 2 || (tokens.length === 1 && HEADER_TOKEN_WORDS.has(lowerTokens[0]));
}

function parseSingleRow(rawLine: string): Omit<ParsedMvLockDevice, 'tempId' | 'isDuplicate' | 'duplicateReason'> | null {
  const cleanedLine = rawLine.trim();
  if (!cleanedLine) return null;

  // Ignore devices explicitly marked as blocked, sold, lost, stolen, or unavailable
  if (SKIP_BLOCKED_OR_SOLD_REGEX.test(cleanedLine)) {
    return null;
  }

  const tokens = splitDelimitedLine(cleanedLine);
  if (isHeaderLine(tokens, cleanedLine)) {
    return null;
  }

  const imei = extractImei(cleanedLine);
  const capacity = extractCapacity(cleanedLine);
  const modelMatch = cleanedLine.match(MODEL_REGEX);
  let model = modelMatch ? normalizeModelCasing(modelMatch[0]) : '';
  const color = extractColor(tokens, cleanedLine);
  const serialNumber = extractSerialNumber(tokens, cleanedLine, imei);

  // Fallback model extraction if non-Apple or unusual format, provided there's an IMEI or Serial
  if (!model && (imei || serialNumber)) {
    const candidateCol = tokens.find((tok) => {
      const t = tok.trim();
      if (!t || t === imei || t === serialNumber) return false;
      if (extractCapacity(t) === t.toUpperCase().replace(/\s+/g, '')) return false;
      if (STATUS_ONLY_WORDS.test(t)) return false;
      if (/^\d{1,5}([.,]\d{2})?$/.test(t)) return false;
      return /[a-zA-Z]{2,}/.test(t);
    });
    if (candidateCol) {
      model = candidateCol.replace(extractCapacity(candidateCol), '').trim() || candidateCol;
    }
  }

  // Must have at least a device model + (IMEI or Serial or Capacity) to be considered a valid device line
  if (!model && !imei) return null;
  if (!imei && !serialNumber && !capacity) return null;

  const finalModel = model || 'iPhone';
  const parts: string[] = [finalModel];
  if (capacity && !finalModel.toLowerCase().includes(capacity.toLowerCase())) {
    parts.push(capacity);
  }
  if (color && !finalModel.toLowerCase().includes(color.toLowerCase())) {
    parts.push(color);
  }

  const displayName = parts.join(' ').replace(/\s+/g, ' ').trim();

  return {
    rawLine: cleanedLine,
    model: finalModel,
    capacity,
    color,
    imei,
    serialNumber,
    displayName,
  };
}

export function parseMvLockInput(
  rawText: string
): Array<Omit<ParsedMvLockDevice, 'isDuplicate' | 'duplicateReason'>> {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);
  const parsedRows: Array<Omit<ParsedMvLockDevice, 'isDuplicate' | 'duplicateReason'>> = [];

  for (const line of lines) {
    const parsed = parseSingleRow(line);
    if (parsed) {
      parsedRows.push({
        ...parsed,
        tempId: crypto.randomUUID(),
      });
    }
  }

  // If line-by-line yielded nothing (e.g., MV Lock card copied across vertical newlines),
  // group consecutive lines into blocks anchored by 15-digit IMEIs.
  if (parsedRows.length === 0) {
    const blocks: string[] = [];
    let buffer: string[] = [];
    for (const line of lines) {
      buffer.push(line);
      if (extractImei(line)) {
        blocks.push(buffer.join(' | '));
        buffer = [];
      }
    }
    if (buffer.length > 0 && blocks.length > 0 && !extractImei(buffer.join(' '))) {
      // trailing attributes like status/color if IMEI appeared earlier
      blocks[blocks.length - 1] = `${blocks[blocks.length - 1]} | ${buffer.join(' | ')}`;
    } else if (buffer.length > 0 && blocks.length === 0) {
      blocks.push(buffer.join(' | '));
    }

    for (const block of blocks) {
      const parsed = parseSingleRow(block);
      if (parsed) {
        parsedRows.push({
          ...parsed,
          tempId: crypto.randomUUID(),
        });
      }
    }
  }

  return parsedRows;
}

export function annotateMvLockDuplicates(
  parsedList: Array<Omit<ParsedMvLockDevice, 'isDuplicate' | 'duplicateReason'>>,
  existingProducts: Product[],
  existingSales: Sale[]
): ParsedMvLockDevice[] {
  const existingImeiMap = new Map<string, 'disponivel' | 'vendido'>();

  for (const p of existingProducts) {
    const digits = (p.imei || '').replace(/\D/g, '');
    if (digits.length >= 11) {
      const isSold = (p.quantity !== undefined ? p.quantity <= 0 : false) || p.status === 'Vendido';
      if (!existingImeiMap.has(digits)) {
        existingImeiMap.set(digits, isSold ? 'vendido' : 'disponivel');
      }
    }
  }

  for (const s of existingSales) {
    const digits = (s.productImei || '').replace(/\D/g, '');
    if (digits.length >= 11 && !existingImeiMap.has(digits)) {
      existingImeiMap.set(digits, 'vendido');
    }
  }

  const seenInBatch = new Set<string>();

  return parsedList.map((item) => {
    const imeiDigits = (item.imei || '').replace(/\D/g, '');
    if (!imeiDigits) {
      return {
        ...item,
        isDuplicate: false,
      };
    }

    const existingStatus = existingImeiMap.get(imeiDigits);
    if (existingStatus) {
      return {
        ...item,
        isDuplicate: true,
        duplicateReason:
          existingStatus === 'vendido' ? 'Já cadastrado (Vendido)' : 'Já cadastrado no estoque',
      };
    }

    if (seenInBatch.has(imeiDigits)) {
      return {
        ...item,
        isDuplicate: true,
        duplicateReason: 'IMEI repetido na importação',
      };
    }

    seenInBatch.add(imeiDigits);
    return {
      ...item,
      isDuplicate: false,
    };
  });
}
