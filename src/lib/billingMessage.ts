import { Client, Installment, Sale, Settings } from '../types';
import { formatLocalDateBR, getLocalDateString, parseDateToMidnight } from './dateUtils';

export type ClientTreatment = 'Sr.' | 'Sra.';

export const LEGACY_DEFAULT_WHATSAPP_TEMPLATE =
  'Olá, {cliente}! Passando para lembrar que a sua parcela {parcela} do produto {produto} no valor de {valor} vence em {vencimento}.\n\nPara facilitar o pagamento, você pode utilizar a chave Pix abaixo:\nChave Pix: {chave_pix}\nBeneficiário: {nome_pix}\n\nSe tiver qualquer dúvida, fique à vontade para falar conosco!';

export const DUE_TODAY_WHATSAPP_TEMPLATE =
  'Olá, {tratamento_e_nome_curto}, tudo bem? Lembrando que hoje ({data_vencimento}) vence a parcela {parcela_atual}/{total_parcelas} do {modelo_aparelho}, no valor de R$ {valor_parcela}.\n' +
  'Chave Pix: {chave_pix}\n' +
  'Beneficiário: {beneficiario}\n' +
  'Pode mandar o comprovante por aqui assim que concluir. Obrigado!';

const MALE_FIRST_NAMES = new Set([
  'abner', 'abraao', 'adalberto', 'adao', 'ademar', 'ademir', 'adilson', 'adolfo', 'adriano',
  'aelton', 'afonso', 'agostinho', 'ailton', 'airton', 'alan', 'alberto', 'alceu', 'alcides', 'aldemir',
  'aldo', 'alecio', 'alejandro', 'alessandro', 'alex', 'alexandre', 'alexsandro', 'alfredo', 'allan',
  'almir', 'aloisio', 'altair', 'alvaro', 'amadeu', 'amauri', 'americo', 'amilcar', 'anderson', 'andre',
  'andrei', 'angelo', 'anibal', 'anselmo', 'anthony', 'antonio', 'antony', 'apolo', 'ariel', 'arilton',
  'aristeu', 'aristides', 'arlindo', 'armando', 'arnaldo', 'arthur', 'artur', 'assis', 'augusto',
  'aurelio', 'avelino', 'benedito', 'benicio', 'benjamin', 'bento', 'bernardo', 'beto', 'breno',
  'bryan', 'caetano', 'caio', 'calebe', 'calixto', 'camilo', 'candido', 'carlos', 'casimiro',
  'cassiano', 'cassio', 'caua', 'caue', 'celio', 'celso', 'cesar', 'cezar', 'charles', 'christian',
  'christopher', 'cicero', 'cid', 'claudio', 'claudionor', 'clayton', 'cleber', 'clebson', 'cleiton',
  'clovis', 'conrado', 'cosme', 'cristiano', 'cristovao', 'dacio', 'daltro', 'damiao', 'daniel',
  'danilo', 'dante', 'dario', 'davi', 'david', 'decio', 'deivid', 'deivison', 'delmar', 'denilson',
  'denis', 'denyson', 'derick', 'diego', 'diogo', 'dionisio', 'dirceu', 'divino', 'djalma',
  'domingos', 'donizete', 'douglas', 'durval', 'edemilson', 'edelson', 'eder', 'ederson', 'edgar',
  'edieik', 'edilson', 'edimar', 'edinaldo', 'edinei', 'edison', 'edivaldo', 'edmilson', 'edmundo',
  'ednaldo', 'edson', 'eduardo', 'edvaldo', 'edvan', 'egidio', 'elias', 'eliel', 'eliezer', 'elio',
  'eliseu', 'eloi', 'elton', 'elvis', 'emanuel', 'emerson', 'emiliano', 'emilio', 'enio', 'enrico',
  'enzo', 'eraldo', 'eric', 'erick', 'erik', 'ernani', 'ernesto', 'esdras', 'estevao', 'euclides',
  'eugenio', 'eurico', 'evaldo', 'evandro', 'everton', 'expedito', 'ezequiel', 'fabiano', 'fabio',
  'fabricio', 'fagner', 'fausto', 'felipe', 'felix', 'fernando', 'filipe', 'flavio', 'francisco',
  'franco', 'fred', 'frederico', 'gabriel', 'gael', 'galileo', 'gaspar', 'genaro', 'genesio',
  'genival', 'geovani', 'geovane', 'geraldo', 'germano', 'gerson', 'getulio', 'gilberto', 'gildasio',
  'gilmar', 'gilson', 'giovane', 'giovani', 'giovanni', 'giulio', 'glauber', 'glauco', 'gleison',
  'gleydson', 'goncalo', 'gregorio', 'guilherme', 'gustavo', 'hamilton', 'haroldo', 'heitor',
  'helder', 'heleno', 'helio', 'henrique', 'henry', 'herbert', 'hercules', 'hermano', 'hermes',
  'hernani', 'higor', 'homero', 'horacio', 'hugo', 'humberto', 'iago', 'ian', 'ibrahim', 'icaro',
  'igor', 'inacio', 'irineu', 'isaac', 'isaias', 'ismael', 'israel', 'italo', 'ivan', 'ivanildo',
  'ivo', 'izaias', 'jackson', 'jaco', 'jader', 'jadson', 'jaime', 'jair', 'jairo', 'james', 'jandir',
  'janio', 'jardel', 'jason', 'jean', 'jeferson', 'jefferson', 'jeronimo', 'jesse', 'jhonatan',
  'joao', 'joaquim', 'jocelio', 'joel', 'john', 'jonas', 'jonatas', 'jonathan', 'jorge', 'josafa',
  'jose', 'joshua', 'josias', 'josimar', 'josue', 'juca', 'juliano', 'julio', 'junior', 'jurandir',
  'juvenal', 'kaio', 'kaue', 'kauan', 'kaua', 'kevin', 'kleber', 'laercio', 'lauro', 'lazaro',
  'leandro', 'leonardo', 'leonel', 'leopoldo', 'levi', 'lino', 'lourival', 'luan', 'luca', 'lucas',
  'lucca', 'luciano', 'lucio', 'luis', 'luiz', 'luka', 'lukas', 'magno', 'maicon', 'manoel',
  'manuel', 'marcel', 'marcelino', 'marcello', 'marcelo', 'marcio', 'marco', 'marcos', 'marcus',
  'mariano', 'mario', 'marlon', 'mateus', 'matheo', 'matheus', 'mauricio', 'maurilio', 'mauro',
  'max', 'maximiliano', 'maxwell', 'messias', 'micael', 'michael', 'michel', 'miguel', 'milton',
  'moacir', 'moises', 'murilo', 'mustafa', 'nathan', 'nelson', 'nestor', 'newton', 'nicolas',
  'nicollas', 'nilson', 'nilton', 'nivaldo', 'noa', 'noah', 'noel', 'nonato', 'norberto', 'odair',
  'odil', 'olavo', 'olimpio', 'omar', 'onofre', 'orlando', 'oscar', 'osmar', 'osvaldo', 'otacilio',
  'otavio', 'otto', 'pablo', 'patrick', 'paulo', 'pedro', 'pericles', 'peterson', 'pietro',
  'plinio', 'rafael', 'raimundo', 'ramiro', 'ramon', 'randerson', 'raul', 'reginaldo', 'reinaldo',
  'renan', 'renato', 'reyne', 'ricardo', 'richard', 'roberto', 'robinson', 'robson', 'rodolfo',
  'rodrigo', 'roger', 'rogerio', 'romario', 'romero', 'romulo', 'ronald', 'ronaldo', 'ronan',
  'roque', 'rubem', 'rubens', 'ruan', 'rui', 'ryan', 'salomao', 'salvador', 'samuel', 'sandro',
  'santiago', 'saulo', 'savio', 'sebastiao', 'sergio', 'severino', 'sidnei', 'sidney', 'silas',
  'silvano', 'silvio', 'simao', 'stenio', 'stevao', 'tadeu', 'tales', 'tarcisio', 'tarsicio',
  'teodoro', 'thales', 'theo', 'thiago', 'thomas', 'tiago', 'tobias', 'tomas', 'tulio', 'ubirajara',
  'ubiratan', 'ulisses', 'vagner', 'valdecir', 'valdemar', 'valdir', 'valmir', 'valter', 'vanderlei',
  'vanderson', 'vicente', 'victor', 'vinicio', 'vinicius', 'virgilio', 'vitor', 'wagner', 'waldir',
  'wallace', 'walter', 'wanderson', 'washington', 'wellington', 'wendel', 'wendell', 'wesley',
  'william', 'willian', 'wilson', 'yago', 'yan', 'yuri', 'zeca', 'zequias',
]);

const FEMALE_FIRST_NAMES = new Set([
  'alice', 'aline', 'amabile', 'angelique', 'arianne', 'ariane', 'arlene', 'astrid', 'beatriz',
  'berenice', 'bernice', 'betania', 'carol', 'caroline', 'carmen', 'catharine', 'celine', 'chloe',
  'clarice', 'clarisse', 'claudete', 'cleide', 'cleonice', 'conceicao', 'cris', 'cristiane',
  'daiane', 'daisy', 'danielle', 'darlene', 'deborah', 'deise', 'denise', 'dirce', 'dolores',
  'dominique', 'dores', 'dulce', 'edilene', 'elaine', 'elen', 'eliane', 'elis', 'elisa', 'elisabete',
  'elisabeth', 'elisangela', 'eliz', 'elizabete', 'elizabeth', 'ellen', 'eloa', 'emelly', 'emily',
  'emilly', 'emanuele', 'emanuely', 'emanuelly', 'esther', 'ester', 'eunice', 'evelin', 'evelyn',
  'fabiane', 'fatima', 'francilene', 'francine', 'gabrielle', 'gabriely', 'gabrielly', 'gisele',
  'giselle', 'gislaine', 'gleice', 'graca', 'helen', 'helenice', 'ines', 'ingrid', 'irene',
  'isabel', 'isabelle', 'isabely', 'isabelly', 'ivete', 'ivone', 'jacqueline', 'janete', 'janice',
  'jaqueline', 'jenifer', 'jennifer', 'jocelaine', 'joyce', 'jucilene', 'juliane', 'kamilly',
  'karen', 'katherine', 'kauany', 'keila', 'keith', 'kellen', 'kelly', 'ketlyn', 'lais', 'layane',
  'leila', 'lenice', 'lilian', 'lourdes', 'louise', 'luciane', 'lucilene', 'luise', 'luize',
  'lurdes', 'luz', 'madalena', 'maiara', 'margaret', 'margarete', 'marilene', 'mariluce',
  'marinete', 'marlene', 'mary', 'mayara', 'melanie', 'mercedes', 'michele', 'michelle', 'miriam',
  'mirian', 'monique', 'naomi', 'natalie', 'nathalie', 'neide', 'nicole', 'nicolle', 'noemi',
  'odalice', 'odete', 'pamela', 'penha', 'rachel', 'raquel', 'rayane', 'rebecca', 'regiane',
  'rose', 'rosilene', 'rute', 'ruth', 'sarah', 'shirley', 'simone', 'socorro', 'solange',
  'stefany', 'stephanie', 'stephany', 'suelen', 'suellen', 'sylvie', 'taila', 'tainara', 'talita',
  'tamires', 'tatiane', 'tayane', 'tayla', 'thainara', 'thais', 'thalita', 'thamires', 'tiffany',
  'valdirene', 'valerie', 'vivian', 'viviane', 'yasmim', 'yasmin', 'zoe',
]);

function normalizeToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

function parseExplicitTreatment(rawText?: string | null): ClientTreatment | null {
  if (!rawText) return null;
  const text = rawText.trim();
  if (!text) return null;

  if (/\b(sra\.?|senhora)\b/i.test(text)) {
    return 'Sra.';
  }
  if (/\b(sr\.?|senhor)\b/i.test(text)) {
    return 'Sr.';
  }
  return null;
}

function inferTreatmentFromNameWord(word?: string): ClientTreatment | null {
  if (!word) return null;
  const normalized = normalizeToken(word);
  if (!normalized) return null;

  if (MALE_FIRST_NAMES.has(normalized)) return 'Sr.';
  if (FEMALE_FIRST_NAMES.has(normalized)) return 'Sra.';

  if (
    normalized.endsWith('a') ||
    normalized.endsWith('elly') ||
    normalized.endsWith('illy') ||
    normalized.endsWith('anny') ||
    normalized.endsWith('ane') ||
    normalized.endsWith('ene') ||
    normalized.endsWith('ine')
  ) {
    return 'Sra.';
  }

  return 'Sr.';
}

export function extractShortClientName(fullName?: string | null): string {
  const cleaned = String(fullName || '')
    .trim()
    .replace(/^(sra?\.?|senhora?)\s+/i, '')
    .trim();

  if (!cleaned) return 'Cliente';

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'Cliente';
  return words.slice(0, 2).join(' ');
}

export function detectClientTreatment(
  fullName?: string | null,
  manualHint?: string | null
): ClientTreatment {
  // 1. Tratamento definido manualmente (no hint/observação do cliente ou prefixado no próprio nome)
  const hintTreatment = parseExplicitTreatment(manualHint);
  if (hintTreatment) return hintTreatment;

  const leadingMatch = String(fullName || '')
    .trim()
    .match(/^(sra?\.?|senhora?)\b/i);
  if (leadingMatch) {
    const prefix = leadingMatch[1].toLowerCase();
    return prefix.startsWith('sra') || prefix === 'senhora' ? 'Sra.' : 'Sr.';
  }

  // 2. Reconhecimento automático pelo primeiro nome
  const shortName = extractShortClientName(fullName);
  const words = shortName.split(/\s+/).filter(Boolean);
  return inferTreatmentFromNameWord(words[0]) || 'Sr.';
}

export function formatClientShortNameWithTreatment(
  fullName?: string | null,
  manualHint?: string | null
): string {
  const shortName = extractShortClientName(fullName);
  const treatment = detectClientTreatment(fullName, manualHint);
  return `${treatment} ${shortName}`;
}

export function formatInstallmentDecimalBRL(value: number): string {
  return Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function isInstallmentDueToday(dueDate?: string | null): boolean {
  if (!dueDate) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parseDateToMidnight(dueDate).getTime() === today.getTime();
}

export function buildInstallmentChargeMessage(params: {
  sale?: Sale;
  installment: Installment;
  client?: Client;
  settings: Settings;
}): string {
  const { sale, installment, client, settings } = params;

  const fullName = installment.client || sale?.client || client?.name || 'Cliente';
  const manualHint =
    (client as any)?.tratamento ||
    (client as any)?.treatment ||
    (sale as any)?.clientTreatment ||
    client?.notes ||
    '';

  const tratamentoENomeCurto = formatClientShortNameWithTreatment(fullName, manualHint);
  const dataVencimento = formatLocalDateBR(installment.dueDate);
  const parcelaAtual = String(installment.number || 1);
  const totalParcelas = String(installment.total || sale?.installmentsCount || 1);
  const modeloAparelho = installment.productName || sale?.productName || 'Aparelho';
  const valorParcelaDecimal = formatInstallmentDecimalBRL(installment.value);
  const valorComSimbolo = Number(installment.value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
  const chavePix = settings.pixKey || settings.op1PixKey || '';
  const beneficiario = settings.pixName || settings.op1PixName || settings.companyName || '';

  const applyPlaceholders = (template: string) =>
    template
      .replace(/{tratamento_e_nome_curto}/g, tratamentoENomeCurto)
      .replace(/{nome_curto}/g, extractShortClientName(fullName))
      .replace(/{tratamento}/g, detectClientTreatment(fullName, manualHint))
      .replace(/{data_vencimento}/g, dataVencimento)
      .replace(/{parcela_atual}/g, parcelaAtual)
      .replace(/{total_parcelas}/g, totalParcelas)
      .replace(/{modelo_aparelho}/g, modeloAparelho)
      .replace(/{valor_parcela}/g, valorParcelaDecimal)
      .replace(/{beneficiario}/g, beneficiario)
      .replace(/{cliente}/g, fullName)
      .replace(/{produto}/g, modeloAparelho)
      .replace(/{parcela}/g, `${parcelaAtual}/${totalParcelas}`)
      .replace(/{valor}/g, valorComSimbolo)
      .replace(/{vencimento}/g, dataVencimento)
      .replace(/{chave_pix}/g, chavePix)
      .replace(/{nome_pix}/g, beneficiario);

  if (isInstallmentDueToday(installment.dueDate)) {
    const custom = settings.whatsappTemplate?.trim();
    if (custom && custom.includes('{tratamento_e_nome_curto}')) {
      return applyPlaceholders(custom);
    }
    return applyPlaceholders(DUE_TODAY_WHATSAPP_TEMPLATE);
  }

  const template = settings.whatsappTemplate || LEGACY_DEFAULT_WHATSAPP_TEMPLATE;
  return applyPlaceholders(template);
}

export function roundWholeBRL(value: number): number {
  const safe = Number(value);
  if (!Number.isFinite(safe) || Number.isNaN(safe) || safe <= 0) return 0;
  return Math.round(safe);
}

export function buildCrediarioSimulationText(params: {
  productName?: string;
  cashPrice: number;
  downPayment: number;
  principalValue: number;
  rate: number;
  installmentsCount: number;
  dateStr?: string;
  includeSurcharge?: boolean;
}): string {
  const {
    productName,
    cashPrice,
    downPayment,
    principalValue,
    rate,
    installmentsCount,
    dateStr = formatLocalDateBR(getLocalDateString()),
    includeSurcharge = false,
  } = params;

  const i = (Number(rate) || 0) / 100;
  const n = installmentsCount > 0 ? installmentsCount : 1;
  const pv = principalValue > 0 ? principalValue : 0;
  const denominator = Math.pow(1 + i, n) - 1;
  const rawPmt =
    i === 0 || denominator <= 0
      ? n > 0
        ? pv / n
        : 0
      : (pv * (i * Math.pow(1 + i, n))) / denominator;
  const safeRawPmt = Number.isFinite(rawPmt) && !Number.isNaN(rawPmt) ? rawPmt : 0;
  const pmt = roundWholeBRL(safeRawPmt);
  const totalInstallments = pmt * n;
  const roundedDown = roundWholeBRL(downPayment);
  const totalPrazo = totalInstallments + roundedDown;
  const effectiveCash = roundWholeBRL(cashPrice > 0 ? cashPrice : pv + roundedDown);
  const surchargeReais = totalPrazo - effectiveCash;
  const surchargePct = effectiveCash > 0 ? (surchargeReais / effectiveCash) * 100 : 0;

  const fmtBRL = (v: number) =>
    roundWholeBRL(v).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const fmtPct = (v: number) =>
    Number(v || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const modelLabel = (productName || '').trim() || 'Aparelho não informado';

  const conditionLines: string[] = [
    '💳 *Condição:* Crediário da Loja',
    ...(roundedDown > 0 ? [`💰 *Entrada:* R$ ${fmtBRL(roundedDown)}`] : []),
    `📦 *Parcelamento:* ${n}x de R$ ${fmtBRL(pmt)}`,
    `📊 *Total a prazo:* R$ ${fmtBRL(totalPrazo)}`,
    ...(includeSurcharge && surchargeReais > 0
      ? [`📈 *Acréscimo no parcelamento:* +R$ ${fmtBRL(surchargeReais)} (+${fmtPct(surchargePct)}%)`]
      : []),
  ];

  const blocks: string[] = [
    `*NEXUS COMMERCE*\n📅 Proposta Comercial • ${dateStr}`,
    `📱 *Produto:* ${modelLabel}\n💵 *Valor à vista:* R$ ${fmtBRL(effectiveCash)}`,
    conditionLines.join('\n'),
    '_Sujeito a disponibilidade e análise cadastral._',
  ];

  return blocks.join('\n\n');
}

export function buildCreditCardSimulationText(params: {
  productName?: string;
  cashPrice: number;
  downPayment: number;
  grossCardTotal: number;
  installmentsCount: number;
  dateStr?: string;
  includeSurcharge?: boolean;
}): string {
  const {
    productName,
    cashPrice,
    downPayment,
    grossCardTotal,
    installmentsCount,
    dateStr = formatLocalDateBR(getLocalDateString()),
    includeSurcharge = false,
  } = params;

  const safeCash = Math.max(0, Number(cashPrice) || 0);
  const safeDown = Math.max(0, Number(downPayment) || 0);
  const safeGross = Math.max(0, Number(grossCardTotal) || 0);
  const n = Math.min(18, Math.max(1, Number(installmentsCount) || 1));
  const installmentVal = n > 0 ? Math.round((safeGross / n) * 100) / 100 : 0;
  const totalPrazo = Math.round((safeDown + safeGross) * 100) / 100;
  const surchargeReais = Math.round((totalPrazo - safeCash) * 100) / 100;
  const surchargePct = safeCash > 0 ? (surchargeReais / safeCash) * 100 : 0;

  const fmtBRL = (v: number) =>
    Number(v || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const fmtPct = (v: number) =>
    Number(v || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const modelLabel = (productName || '').trim() || 'Aparelho não informado';

  const roundedDown = Math.round(safeDown * 100) / 100;
  const conditionLines: string[] = [
    '💳 *Condição:* Cartão de crédito',
    ...(roundedDown > 0
      ? [
          `💰 *Entrada:* R$ ${fmtBRL(roundedDown)}`,
          `💳 *Valor no cartão:* R$ ${fmtBRL(safeGross)}`,
        ]
      : []),
    `📦 *Parcelamento:* ${n}x de R$ ${fmtBRL(installmentVal)}`,
    `📊 *Total a prazo:* R$ ${fmtBRL(totalPrazo)}`,
    ...(includeSurcharge && surchargeReais > 0 && safeGross > 0
      ? [`📈 *Acréscimo no parcelamento:* +R$ ${fmtBRL(surchargeReais)} (+${fmtPct(surchargePct)}%)`]
      : []),
  ];

  const blocks: string[] = [
    `*NEXUS COMMERCE*\n📅 Proposta Comercial • ${dateStr}`,
    `📱 *Produto:* ${modelLabel}\n💵 *Valor à vista:* R$ ${fmtBRL(safeCash)}`,
    conditionLines.join('\n'),
    '_Sujeito a disponibilidade e aprovação no cartão de crédito._',
  ];

  return blocks.join('\n\n');
}
