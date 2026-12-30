import { Client, Installment, Sale, Settings } from '../types';
import { auth } from './firebase';
import { extractDueDay, formatLocalDateBR } from './dateUtils';
import { getSystemSellerName } from './pdfGenerator';

export interface IdfaceCadastroUpdate {
  cadastroId: string;
  clientId?: string;
  referencia?: string;
  ownerUid?: string;
  status: string;
  name?: string;
  cpf?: string;
  rg?: string;
  phone?: string;
  email?: string;
  address?: string;
  income?: string;
  link?: string;
  faceScore?: number;
  expiresAt?: string;
  alerts?: string[];
  updatedAt: string;
  event?: string;
}

export interface IdfaceContratoUpdate {
  contratoId: string;
  saleId?: string;
  ownerUid?: string;
  status: string;
  link?: string;
  signedAt?: string;
  updatedAt: string;
  event?: string;
}

export interface CreateIdfaceCadastroPayload {
  id?: string;
  referencia?: string;
  nome?: string;
  cpf?: string;
  telefone?: string;
  email?: string;
  validade_horas?: number;
}

export interface CreateIdfaceCadastroResult {
  ok: true;
  cadastro_id: string;
  link: string;
  status: string;
  referencia?: string;
  validade_horas?: number;
  expires_at?: string;
}

export interface CreateIdfaceContratoPayload {
  referencia: string;
  titulo: string;
  conteudo: string;
  cadastro_id?: string;
  signatario?: {
    nome: string;
    cpf?: string;
    telefone?: string;
    email?: string;
  };
}

export interface CreateIdfaceContratoResult {
  ok: true;
  contrato_id: string;
  link: string;
  status: string;
}

export interface SyncIdfacePayload {
  cadastros?: Array<{ clientId?: string; cadastroId?: string }>;
  contratos?: Array<{ saleId?: string; contratoId?: string }>;
  forceRefresh?: boolean;
}

export interface IdfaceConfigStatus {
  hasApiKey: boolean;
  hasWebhookSecret: boolean;
  apiKeySource?: 'runtime' | 'env' | 'none';
  webhookSecretSource?: 'runtime' | 'env' | 'none';
  apiKeyMasked?: string;
  webhookSecretMasked?: string;
  updatedAt?: string;
}

export interface SyncIdfaceResult {
  ok: true;
  cadastros: IdfaceCadastroUpdate[];
  contratos: IdfaceContratoUpdate[];
  configStatus?: IdfaceConfigStatus;
  syncError?: { statusCode: number; message: string };
}

export class IdfaceHttpError extends Error {
  statusCode: number;
  details?: string;
  constructor(statusCode: number, message: string, details?: string) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

async function getBearerAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new IdfaceHttpError(401, 'Faça login para utilizar os recursos do IDface.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function requestAuthorizedJson<T>(url: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const headers = await getBearerAuthHeaders();
  const res = await fetch(url, {
    method,
    headers,
    ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: text };
  }
  if (!res.ok) {
    const statusCode = Number(json?.statusCode || res.status || 500);
    const message = json?.error || json?.message || `Erro na comunicação com o servidor (${statusCode}).`;
    const details = typeof json?.details === 'string' ? json.details : undefined;
    throw new IdfaceHttpError(statusCode, message, details);
  }
  return json as T;
}

export async function fetchIdfaceConfigStatus(): Promise<IdfaceConfigStatus> {
  const res = await requestAuthorizedJson<{ ok: true; status: IdfaceConfigStatus }>(
    '/api/idface/config',
    'GET'
  );
  return res.status;
}

export async function saveIdfaceConfig(payload: {
  apiKey?: string;
  webhookSecret?: string;
  clearApiKey?: boolean;
  clearWebhookSecret?: boolean;
}): Promise<IdfaceConfigStatus> {
  const res = await requestAuthorizedJson<{ ok: true; status: IdfaceConfigStatus }>(
    '/api/idface/config',
    'POST',
    payload
  );
  return res.status;
}

export async function createIdfaceCadastro(
  payload: CreateIdfaceCadastroPayload
): Promise<CreateIdfaceCadastroResult> {
  return requestAuthorizedJson<CreateIdfaceCadastroResult>('/api/idface/criar-cadastro', 'POST', payload);
}

export async function createIdfaceContrato(
  payload: CreateIdfaceContratoPayload
): Promise<CreateIdfaceContratoResult> {
  return requestAuthorizedJson<CreateIdfaceContratoResult>('/api/idface/criar-contrato', 'POST', payload);
}

export async function syncIdfaceUpdates(
  payload: SyncIdfacePayload
): Promise<SyncIdfaceResult> {
  return requestAuthorizedJson<SyncIdfaceResult>('/api/idface/sync', 'POST', payload);
}

export function isIdfaceCadastroConcluded(status?: string): boolean {
  const s = String(status || '').trim().toLowerCase();
  return (
    s === 'concluido' ||
    s === 'concluído' ||
    s === 'aprovado' ||
    s === 'verificado' ||
    s === 'completed' ||
    s === 'approved' ||
    s === 'verified'
  );
}

export function getIdfaceStatusMeta(
  status?: string,
  context: 'cadastro' | 'contrato' = 'cadastro'
): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  const s = String(status || '').trim().toLowerCase();
  if (!s) {
    return {
      label: context === 'cadastro' ? 'Não enviado' : 'Não gerado',
      tone: 'neutral',
    };
  }
  if (s === 'assinado' || s === 'signed') {
    return { label: 'Assinado', tone: 'success' };
  }
  if (isIdfaceCadastroConcluded(s)) {
    return { label: 'Verificado', tone: 'success' };
  }
  if (s === 'em_analise' || s === 'em análise' || s === 'analise') {
    return { label: 'Em Análise', tone: 'warning' };
  }
  if (s === 'recusado' || s === 'rejeitado' || s === 'rejected' || s === 'cancelado') {
    return { label: 'Recusado', tone: 'danger' };
  }
  if (s === 'pendente' || s === 'aguardando') {
    return { label: 'Pendente', tone: 'warning' };
  }
  return { label: s.replace(/_/g, ' '), tone: 'neutral' };
}

export function buildWhatsAppDirectUrl(phone: string | undefined, message: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  if (!digits) {
    return `https://wa.me/?text=${encoded}`;
  }
  const normalized = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  return `https://wa.me/${normalized}?text=${encoded}`;
}

export async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(textarea);
    }
  }
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoneyBR(val: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    Number.isFinite(val) ? val : 0
  );
}

/**
 * Generates clean semantic HTML (strictly no <script>, <style>, or <img> tags)
 * for IDface POST /v1/contratos.
 */
export function buildCleanContractHtmlForIdface(
  sale: Sale,
  settings: Settings,
  installments: Installment[],
  clientRecord?: Client | null
): string {
  const company = (settings.companyName || 'NEXUS COMMERCE').toUpperCase();
  const sellerName = getSystemSellerName(settings, sale);
  const cleanId = (sale.id || '').substring(0, 8).toUpperCase();
  const dateFormatted = formatLocalDateBR(sale.date || sale.createdAt || new Date());

  const buyerName = (clientRecord?.name || sale.client || 'COMPRADOR').toUpperCase();
  const buyerCpf = (sale.clientCpf || clientRecord?.cpf || 'Registrado em Sistema').trim();
  const buyerRg = (sale.clientRg || clientRecord?.rg || '').trim();
  const buyerPhone = (sale.clientPhone || clientRecord?.phone || 'N/A').trim();
  const buyerAddress = (sale.clientAddress || clientRecord?.address || '').trim();

  const productName = (sale.productName || 'PRODUTO REGISTRADO').toUpperCase();
  const productColor = (sale.productColor || '').trim();
  const productImei = (sale.productImei || '').trim();

  let dueDay = '—';
  if (installments && installments.length > 0) {
    const firstMatch = installments
      .filter((i) => i.saleId === sale.id)
      .sort((a, b) => a.number - b.number)[0];
    if (firstMatch?.dueDate) {
      dueDay = extractDueDay(firstMatch.dueDate);
    }
  }
  if (dueDay === '—' && sale.date) {
    dueDay = extractDueDay(sale.date);
  }

  const downPayment = Math.max(0, Number(sale.downPayment) || 0);
  const installmentsCount = sale.installmentsCount || 1;
  const installmentVal = Number(sale.installmentValue) || 0;
  const installmentsTotal = Number((installmentsCount * installmentVal).toFixed(2));
  const isInterest = Boolean(sale.isInterestOnly);
  const interestRate = Number(sale.interestRate) || 0;
  const parcelLabel = installmentsCount === 1 ? 'parcela' : 'parcelas';
  const planoPagtoText = isInterest
    ? `${installmentsCount} ${parcelLabel} de juros mensais de ${formatMoneyBR(installmentVal)} (${interestRate}% a.m.)`
    : `${installmentsCount} ${parcelLabel} de ${formatMoneyBR(installmentVal)}`;

  return [
    '<div>',
    `<h2>CONTRATO DE COMPRA E VENDA COM RESERVA DE DOMÍNIO — Nº CT-${escapeHtml(cleanId)}</h2>`,
    `<p><strong>Empresa:</strong> ${escapeHtml(company)} | <strong>Emissão:</strong> ${escapeHtml(dateFormatted)}</p>`,
    '<h3>Quadro-Resumo da Transação</h3>',
    '<table>',
    '<tbody>',
    `<tr><th>Vendedor(a)</th><td>${escapeHtml(sellerName)}</td></tr>`,
    `<tr><th>Comprador(a)</th><td>${escapeHtml(buyerName)}</td></tr>`,
    `<tr><th>CPF${buyerRg ? ' / RG' : ''}</th><td>${escapeHtml(buyerCpf)}${buyerRg ? ` • RG: ${escapeHtml(buyerRg)}` : ''}</td></tr>`,
    `<tr><th>Telefone</th><td>${escapeHtml(buyerPhone)}</td></tr>`,
    buyerAddress ? `<tr><th>Endereço</th><td>${escapeHtml(buyerAddress)}</td></tr>` : '',
    `<tr><th>Produto / Bem Alienado</th><td>${escapeHtml(productName)}${productColor ? ` • COR: ${escapeHtml(productColor.toUpperCase())}` : ''}${productImei ? ` • IMEI: ${escapeHtml(productImei)}` : ''}</td></tr>`,
    `<tr><th>Valor Total do Aparelho</th><td>${escapeHtml(formatMoneyBR(sale.total))}</td></tr>`,
    `<tr><th>Entrada Paga</th><td>${escapeHtml(downPayment > 0 ? formatMoneyBR(downPayment) : 'Sem entrada')}</td></tr>`,
    `<tr><th>Total em Parcelas</th><td>${escapeHtml(formatMoneyBR(installmentsTotal))}</td></tr>`,
    `<tr><th>Plano de Pagamento</th><td>${escapeHtml(planoPagtoText)}</td></tr>`,
    `<tr><th>Vencimento</th><td>Todo dia ${escapeHtml(dueDay)} de cada mês</td></tr>`,
    '</tbody>',
    '</table>',
    '<h3>Cláusula 1ª – Das Partes Contratantes</h3>',
    `<p>Pelo presente instrumento particular, de um lado denominada(o) <strong>VENDEDOR(A)</strong>: <strong>${escapeHtml(sellerName)}</strong> (${escapeHtml(company)}); e de outro lado denominada(o) <strong>COMPRADOR(A)</strong>: <strong>${escapeHtml(buyerName)}</strong>, CPF nº <strong>${escapeHtml(buyerCpf)}</strong>${buyerRg ? `, RG nº <strong>${escapeHtml(buyerRg)}</strong>` : ''}, telefone <strong>${escapeHtml(buyerPhone)}</strong>${buyerAddress ? `, residente em ${escapeHtml(buyerAddress)}` : ''}, firmam o presente compromisso de compra e venda mercantil.</p>`,
    '<h3>Cláusula 2ª – Do Objeto e Reserva de Domínio</h3>',
    `<p>O presente contrato tem por objeto a venda com reserva de domínio (nos termos do art. 521 e seguintes do Código Civil) do bem: <strong>${escapeHtml(productName)}${productColor ? ` • COR: ${escapeHtml(productColor.toUpperCase())}` : ''}${productImei ? ` (IMEI: ${escapeHtml(productImei)})` : ''}</strong>, entregue em perfeitas condições de uso, conferido e aceito pelo Comprador. A propriedade resolúvel do bem permanece com o VENDEDOR até a liquidação integral de todas as parcelas pactuadas neste instrumento.</p>`,
    '<h3>Cláusula 3ª – Do Preço, Condições e Amortização</h3>',
    `<p>O valor integral estipulado é de <strong>${escapeHtml(formatMoneyBR(sale.total))}</strong>${downPayment > 0 ? `, com entrada paga de <strong>${escapeHtml(formatMoneyBR(downPayment))}</strong>` : ''} e total a pagar em parcelas de <strong>${escapeHtml(formatMoneyBR(installmentsTotal))}</strong> (${escapeHtml(planoPagtoText)}), a ser liquidado conforme discriminado no Quadro-Resumo, com vencimento todo dia <strong>${escapeHtml(dueDay)}</strong> de cada mês subsequente. É assegurado ao Comprador o direito de realizar quitações antecipadas ou amortizações com o devido abatimento proporcional.</p>`,
    '<h3>Cláusula 4ª – Da Tolerância, Encargos e Restrição por Atraso</h3>',
    '<p>Eventual atraso na quitação de parcelas acarretará multa moratória de 2% (dois por cento) sobre o valor vencido, acrescida de juros de mora de 1% (um por cento) ao mês, calculados pro rata die até a efetiva quitação. Após 3 (três) dias corridos de atraso, o Vendedor fica autorizado a aplicar restrição parcial de funcionalidades do aparelho, exibindo na tela o contato para negociação. Persistindo a inadimplência após 5 (cinco) dias corridos de atraso, o Vendedor fica autorizado a realizar o bloqueio total do funcionamento do aparelho até a regularização do débito. O desbloqueio será efetuado em até 24 (vinte e quatro) horas após a confirmação do pagamento integral. Fica expressamente proibida qualquer tentativa de remoção, formatação clandestina ou burla do sistema de segurança do dispositivo pelo comprador, sob pena de vencimento antecipado de todo o saldo devedor e adoção das medidas legais cabíveis.</p>',
    '<h3>Cláusula 5ª – Da Eficácia, Notificações e Confissão de Dívida</h3>',
    '<p>As partes reconhecem a plena validade jurídica deste instrumento eletrônico e de seus respectivos comprovantes, constituindo confissão líquida, certa e exigível de dívida nos termos do art. 784, inciso III do Código de Processo Civil Brasileiro. Fica acordado que avisos, notificações e cobranças enviadas por meio do aplicativo de mensagens WhatsApp ao número cadastrado pelo Comprador possuem plena validade jurídica para fins de comunicação formal.</p>',
    '<h3>Cláusula 6ª – Do Foro</h3>',
    '<p>Fica eleito o foro da comarca da sede do Vendedor para dirimir quaisquer dúvidas decorrentes do presente contrato.</p>',
    '</div>',
  ]
    .filter(Boolean)
    .join('\n');
}
