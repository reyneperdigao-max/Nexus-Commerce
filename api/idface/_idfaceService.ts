import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

const IDFACE_API_BASE = 'https://api.useidface.com/v1';
const STORE_FILE_PATH = '/tmp/nexus-idface-store.json';
const SECRETS_FILE_PATH = '/tmp/nexus-idface-secrets.json';

const PLACEHOLDER_SECRETS = new Set([
  'MY_IDFACE_API_KEY',
  'MY_IDFACE_WEBHOOK_SECRET',
  'SUA_CHAVE_API_IDFACE',
  'SEU_SEGREDO_WEBHOOK_IDFACE',
]);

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

export interface IdfaceConfigStatus {
  hasApiKey: boolean;
  hasWebhookSecret: boolean;
  apiKeySource: 'runtime' | 'env' | 'none';
  webhookSecretSource: 'runtime' | 'env' | 'none';
  apiKeyMasked?: string;
  webhookSecretMasked?: string;
  updatedAt?: string;
}

interface IdfaceRuntimeSecrets {
  apiKey?: string;
  webhookSecret?: string;
  updatedAt?: string;
  updatedByUid?: string;
}

interface IdfaceStoreState {
  cadastrosById: Record<string, IdfaceCadastroUpdate>;
  cadastrosByClientId: Record<string, IdfaceCadastroUpdate>;
  contratosById: Record<string, IdfaceContratoUpdate>;
  contratosBySaleId: Record<string, IdfaceContratoUpdate>;
}

let memoryStore: IdfaceStoreState | null = null;
let memorySecrets: IdfaceRuntimeSecrets | null = null;

function sanitizeSecretValue(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || PLACEHOLDER_SECRETS.has(trimmed)) return '';
  return trimmed;
}

function maskSecret(secret: string): string | undefined {
  if (!secret) return undefined;
  if (secret.length <= 8) return '••••••••';
  const prefix = secret.startsWith('mva_') ? secret.slice(0, 8) : secret.slice(0, 4);
  const suffix = secret.slice(-4);
  return `${prefix}••••${suffix}`;
}

function readRuntimeSecrets(): IdfaceRuntimeSecrets {
  if (memorySecrets) return memorySecrets;
  try {
    if (fs.existsSync(SECRETS_FILE_PATH)) {
      const raw = fs.readFileSync(SECRETS_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memorySecrets = {
          apiKey: sanitizeSecretValue(parsed.apiKey) || undefined,
          webhookSecret: sanitizeSecretValue(parsed.webhookSecret) || undefined,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
          updatedByUid: typeof parsed.updatedByUid === 'string' ? parsed.updatedByUid : undefined,
        };
        return memorySecrets;
      }
    }
  } catch {
    // Ignore corrupt runtime secrets cache
  }
  memorySecrets = {};
  return memorySecrets;
}

function writeRuntimeSecrets(next: IdfaceRuntimeSecrets) {
  memorySecrets = next;
  try {
    fs.writeFileSync(SECRETS_FILE_PATH, JSON.stringify(next), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Non-fatal on read-only paths
  }
}

function resolveApiKeyWithSource(): { value: string; source: 'runtime' | 'env' | 'none' } {
  const runtime = readRuntimeSecrets();
  const runtimeKey = sanitizeSecretValue(runtime.apiKey);
  if (runtimeKey) return { value: runtimeKey, source: 'runtime' };

  const envKey = sanitizeSecretValue(process.env.IDFACE_API_KEY);
  if (envKey) return { value: envKey, source: 'env' };

  return { value: '', source: 'none' };
}

function resolveWebhookSecretWithSource(): { value: string; source: 'runtime' | 'env' | 'none' } {
  const runtime = readRuntimeSecrets();
  const runtimeSecret = sanitizeSecretValue(runtime.webhookSecret);
  if (runtimeSecret) return { value: runtimeSecret, source: 'runtime' };

  const envSecret = sanitizeSecretValue(process.env.IDFACE_WEBHOOK_SECRET);
  if (envSecret) return { value: envSecret, source: 'env' };

  return { value: '', source: 'none' };
}

function readStore(): IdfaceStoreState {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_FILE_PATH)) {
      const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memoryStore = {
          cadastrosById: parsed.cadastrosById || {},
          cadastrosByClientId: parsed.cadastrosByClientId || {},
          contratosById: parsed.contratosById || {},
          contratosBySaleId: parsed.contratosBySaleId || {},
        };
        return memoryStore;
      }
    }
  } catch {
    // Ignore corrupt cache and start fresh
  }
  memoryStore = {
    cadastrosById: {},
    cadastrosByClientId: {},
    contratosById: {},
    contratosBySaleId: {},
  };
  return memoryStore;
}

function writeStore(store: IdfaceStoreState) {
  memoryStore = store;
  try {
    fs.writeFileSync(STORE_FILE_PATH, JSON.stringify(store), 'utf8');
  } catch {
    // Non-fatal in read-only serverless environments
  }
}

function getFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (parsed?.projectId) return String(parsed.projectId);
    }
  } catch {
    // Ignore
  }
  return 'gen-lang-client-0767050259';
}

function getAdminApp(): App {
  if (getApps().length > 0) return getApp();
  return initializeApp({
    projectId: getFirebaseProjectId(),
  });
}

export function getIdfaceConfigStatus(): IdfaceConfigStatus {
  const apiKey = resolveApiKeyWithSource();
  const webhookSecret = resolveWebhookSecretWithSource();
  const runtime = readRuntimeSecrets();
  return {
    hasApiKey: Boolean(apiKey.value),
    hasWebhookSecret: Boolean(webhookSecret.value),
    apiKeySource: apiKey.source,
    webhookSecretSource: webhookSecret.source,
    ...(apiKey.value ? { apiKeyMasked: maskSecret(apiKey.value) } : {}),
    ...(webhookSecret.value ? { webhookSecretMasked: maskSecret(webhookSecret.value) } : {}),
    ...(runtime.updatedAt ? { updatedAt: runtime.updatedAt } : {}),
  };
}

export function saveRuntimeIdfaceConfig(
  ownerUid: string,
  body: Record<string, unknown>
): IdfaceConfigStatus {
  const current = readRuntimeSecrets();
  const next: IdfaceRuntimeSecrets = { ...current };
  let touched = false;

  if (body.clearApiKey === true) {
    delete next.apiKey;
    touched = true;
  } else if (typeof body.apiKey === 'string') {
    const cleaned = sanitizeSecretValue(body.apiKey);
    if (!cleaned && body.apiKey.trim().length > 0) {
      throw new HttpError(400, 'Informe uma chave IDFACE_API_KEY real (não use valores de exemplo).');
    }
    if (cleaned) {
      if (cleaned.length > 300) {
        throw new HttpError(400, 'Chave IDFACE_API_KEY excede o tamanho máximo permitido.');
      }
      next.apiKey = cleaned;
      touched = true;
    }
  }

  if (body.clearWebhookSecret === true) {
    delete next.webhookSecret;
    touched = true;
  } else if (typeof body.webhookSecret === 'string') {
    const cleaned = sanitizeSecretValue(body.webhookSecret);
    if (!cleaned && body.webhookSecret.trim().length > 0) {
      throw new HttpError(400, 'Informe um segredo IDFACE_WEBHOOK_SECRET real.');
    }
    if (cleaned) {
      if (cleaned.length > 300) {
        throw new HttpError(400, 'Segredo IDFACE_WEBHOOK_SECRET excede o tamanho máximo permitido.');
      }
      next.webhookSecret = cleaned;
      touched = true;
    }
  }

  if (!touched) {
    throw new HttpError(400, 'Informe a chave da API ou o segredo do Webhook para salvar.');
  }

  next.updatedAt = new Date().toISOString();
  next.updatedByUid = ownerUid;
  writeRuntimeSecrets(next);
  return getIdfaceConfigStatus();
}

export async function verifyFirebaseBearerToken(authHeader?: string | string[]): Promise<DecodedIdToken> {
  const headerVal = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!headerVal || !headerVal.startsWith('Bearer ')) {
    throw new HttpError(401, 'Token de autenticação ausente.');
  }
  const token = headerVal.slice('Bearer '.length).trim();
  if (!token) {
    throw new HttpError(401, 'Token de autenticação inválido.');
  }
  try {
    const app = getAdminApp();
    return await getAuth(app).verifyIdToken(token);
  } catch {
    throw new HttpError(401, 'Sessão expirada ou inválida. Faça login novamente.');
  }
}

export class HttpError extends Error {
  statusCode: number;
  details?: string;
  constructor(statusCode: number, message: string, details?: string) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

function getIdfaceApiKey(): string {
  const resolved = resolveApiKeyWithSource();
  if (!resolved.value) {
    throw new HttpError(
      503,
      'Chave da API do IDface (IDFACE_API_KEY) não configurada. Configure a chave em Configurações > IDface (e confira a confirmação da loja no IDface).'
    );
  }
  return resolved.value;
}

function cleanStr(val: unknown, maxLen: number): string | undefined {
  if (val === undefined || val === null) return undefined;
  const trimmed = String(val).trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function cleanFaceScore(rawVal: unknown): number | undefined {
  if (rawVal === undefined || rawVal === null || rawVal === '') return undefined;
  const parsed = typeof rawVal === 'number' ? rawVal : Number(String(rawVal).replace(',', '.').replace('%', '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  if (parsed <= 1 && parsed > 0) {
    return Number((parsed * 100).toFixed(1));
  }
  if (parsed > 100) return 100;
  return Number(parsed.toFixed(1));
}

export function sanitizeIdfaceHtml(rawHtml: string): string {
  let html = String(rawHtml || '');
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  html = html.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  html = html.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, '');
  html = html.replace(/<object\b[^>]*>[\s\S]*?<\/object\s*>/gi, '');
  html = html.replace(/<embed\b[^>]*\/?>/gi, '');
  html = html.replace(/<svg\b[^>]*>[\s\S]*?<\/svg\s*>/gi, '');
  html = html.replace(/<(?:img|link|meta|base)\b[^>]*\/?>/gi, '');
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data):[\s\S]*?\2/gi, '$1="#"');
  return html.trim();
}

function formatAddressField(rawAddr: unknown): string | undefined {
  if (!rawAddr) return undefined;
  if (typeof rawAddr === 'string') {
    return cleanStr(rawAddr, 400);
  }
  if (typeof rawAddr === 'object') {
    const a = rawAddr as Record<string, unknown>;
    const street = cleanStr(a.logradouro || a.rua || a.endereco || a.street, 180);
    const num = cleanStr(a.numero || a.number, 24);
    const comp = cleanStr(a.complemento || a.complement, 80);
    const district = cleanStr(a.bairro || a.neighborhood, 80);
    const city = cleanStr(a.cidade || a.municipio || a.city, 80);
    const state = cleanStr(a.estado || a.uf || a.state, 20);
    const cep = cleanStr(a.cep || a.zip, 20);

    const streetLine = [street, num ? `nº ${num}` : undefined, comp].filter(Boolean).join(', ');
    const cityState = [city, state].filter(Boolean).join('/');
    const composed = [streetLine, district, cityState, cep ? `CEP ${cep}` : undefined]
      .filter(Boolean)
      .join(' - ');
    return cleanStr(composed, 400);
  }
  return undefined;
}

function formatIncomeField(rawIncome: unknown): string | undefined {
  if (rawIncome === undefined || rawIncome === null || rawIncome === '') return undefined;
  if (typeof rawIncome === 'number' && Number.isFinite(rawIncome)) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
      .format(rawIncome)
      .slice(0, 120);
  }
  const str = String(rawIncome).trim();
  if (!str) return undefined;
  if (/^\d+(?:[.,]\d+)?$/.test(str)) {
    const num = Number(str.replace(',', '.'));
    if (Number.isFinite(num)) {
      return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
        .format(num)
        .slice(0, 120);
    }
  }
  return str.slice(0, 120);
}

function extractAlertsList(raw: any): string[] | undefined {
  const candidates: unknown[] = [];
  const collect = (val: unknown) => {
    if (!val) return;
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string') {
          const t = item.trim();
          if (t) candidates.push(t);
        } else if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const text = cleanStr(obj.mensagem || obj.message || obj.titulo || obj.tipo || obj.descricao || obj.code, 200);
          if (text) candidates.push(text);
        }
      }
    } else if (typeof val === 'string' && val.trim()) {
      candidates.push(val.trim());
    }
  };

  collect(raw?.alertas);
  collect(raw?.alerts);
  collect(raw?.data?.alertas);
  collect(raw?.data?.alerts);
  collect(raw?.dados?.alertas);
  collect(raw?.verificacao?.alertas);
  collect(raw?.analise?.alertas);

  const deduped = Array.from(new Set(candidates.map((c) => String(c).slice(0, 200)))).slice(0, 12);
  return deduped.length > 0 ? deduped : undefined;
}

function normalizeIdfaceStatus(rawStatus: unknown, fallback = 'pendente'): string {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (!s) return fallback;
  return s.slice(0, 64);
}

function extractCadastroNormalized(
  rawData: any,
  fallbackIds: { cadastroId?: string; clientId?: string; ownerUid?: string; event?: string }
): IdfaceCadastroUpdate {
  const root = rawData?.data && typeof rawData.data === 'object' ? rawData.data : rawData || {};
  const dados = root?.dados && typeof root.dados === 'object' ? root.dados : {};
  const pessoa = root?.pessoa && typeof root.pessoa === 'object' ? root.pessoa : {};
  const docObj = root?.documento && typeof root.documento === 'object' ? root.documento : {};
  const bioObj = root?.biometria && typeof root.biometria === 'object' ? root.biometria : {};
  const livenessObj = root?.liveness && typeof root.liveness === 'object' ? root.liveness : {};

  const cadastroId =
    cleanStr(
      root?.cadastro_id || root?.id || rawData?.cadastro_id || fallbackIds.cadastroId,
      128
    ) || '';

  const referencia = cleanStr(root?.referencia || rawData?.referencia || fallbackIds.clientId, 128);
  const clientId = referencia;

  const name = cleanStr(
    root?.nome || dados?.nome || pessoa?.nome || root?.nome_completo || dados?.nome_completo,
    200
  );
  const cpf = cleanStr(root?.cpf || dados?.cpf || pessoa?.cpf, 40);
  const rg = cleanStr(
    root?.rg ||
      dados?.rg ||
      pessoa?.rg ||
      docObj?.rg ||
      docObj?.numero ||
      root?.rg_numero ||
      dados?.rg_numero,
    40
  );
  const phone = cleanStr(
    root?.telefone || root?.celular || dados?.telefone || dados?.celular || pessoa?.telefone,
    40
  );
  const email = cleanStr(root?.email || dados?.email || pessoa?.email, 320);
  const address =
    formatAddressField(root?.endereco || dados?.endereco || pessoa?.endereco) ||
    cleanStr(
      [
        root?.logradouro || dados?.logradouro,
        root?.numero || dados?.numero,
        root?.bairro || dados?.bairro,
        root?.cidade || dados?.cidade,
        root?.uf || root?.estado || dados?.uf || dados?.estado,
      ]
        .filter(Boolean)
        .join(', '),
      400
    );
  const income = formatIncomeField(
    root?.renda ?? root?.renda_mensal ?? dados?.renda ?? dados?.renda_mensal ?? pessoa?.renda
  );
  const link = cleanStr(root?.link || root?.url || rawData?.link || rawData?.url, 1024);
  const expiresAt = cleanStr(
    root?.expira_em || root?.expires_at || rawData?.expira_em || rawData?.expires_at,
    64
  );
  const faceScore = cleanFaceScore(
    root?.nota_rosto ??
      root?.face_score ??
      root?.score_facial ??
      root?.similaridade ??
      bioObj?.nota ??
      bioObj?.score ??
      livenessObj?.score ??
      dados?.nota_rosto
  );
  const alerts = extractAlertsList(rawData);

  const statusFallback = fallbackIds.event === 'cadastro.concluido' ? 'concluido' : 'pendente';
  const status = normalizeIdfaceStatus(
    root?.status_verificacao || root?.verificacao_status || root?.status || rawData?.status,
    statusFallback
  );

  return {
    cadastroId,
    ...(clientId ? { clientId } : {}),
    ...(referencia ? { referencia } : {}),
    ...(fallbackIds.ownerUid ? { ownerUid: fallbackIds.ownerUid } : {}),
    status,
    ...(name ? { name } : {}),
    ...(cpf ? { cpf } : {}),
    ...(rg ? { rg } : {}),
    ...(phone ? { phone } : {}),
    ...(email ? { email } : {}),
    ...(address ? { address } : {}),
    ...(income ? { income } : {}),
    ...(link ? { link } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(faceScore !== undefined ? { faceScore } : {}),
    ...(alerts ? { alerts } : {}),
    updatedAt: new Date().toISOString(),
    ...(fallbackIds.event ? { event: fallbackIds.event } : {}),
  };
}

function extractContratoNormalized(
  rawData: any,
  fallbackIds: { contratoId?: string; saleId?: string; ownerUid?: string; event?: string }
): IdfaceContratoUpdate {
  const root = rawData?.data && typeof rawData.data === 'object' ? rawData.data : rawData || {};
  const contratoId =
    cleanStr(
      root?.contrato_id || root?.id || rawData?.contrato_id || fallbackIds.contratoId,
      128
    ) || '';
  const saleId = cleanStr(root?.referencia || rawData?.referencia || fallbackIds.saleId, 128);
  const link = cleanStr(root?.link || root?.url || rawData?.link || rawData?.url, 1024);
  const signedAt = cleanStr(
    root?.assinado_em || root?.signed_at || rawData?.assinado_em,
    64
  );

  let eventFallback = 'pendente';
  if (fallbackIds.event === 'contrato.assinado') eventFallback = 'assinado';
  else if (fallbackIds.event === 'contrato.em_analise') eventFallback = 'em_analise';
  else if (fallbackIds.event === 'contrato.recusado') eventFallback = 'recusado';

  const status =
    fallbackIds.event && fallbackIds.event.startsWith('contrato.')
      ? eventFallback
      : normalizeIdfaceStatus(root?.status || rawData?.status, eventFallback);

  return {
    contratoId,
    ...(saleId ? { saleId } : {}),
    ...(fallbackIds.ownerUid ? { ownerUid: fallbackIds.ownerUid } : {}),
    status,
    ...(link ? { link } : {}),
    ...(signedAt ? { signedAt } : {}),
    updatedAt: new Date().toISOString(),
    ...(fallbackIds.event ? { event: fallbackIds.event } : {}),
  };
}

function saveCadastroUpdateToStore(update: IdfaceCadastroUpdate) {
  const store = readStore();
  const prevById = update.cadastroId ? store.cadastrosById[update.cadastroId] : undefined;
  const prevByClient = update.clientId ? store.cadastrosByClientId[update.clientId] : undefined;
  const merged: IdfaceCadastroUpdate = {
    ...(prevByClient || {}),
    ...(prevById || {}),
    ...update,
    ownerUid: update.ownerUid || prevById?.ownerUid || prevByClient?.ownerUid,
    clientId: update.clientId || prevById?.clientId || prevByClient?.clientId,
    referencia: update.referencia || prevById?.referencia || prevByClient?.referencia,
    cadastroId: update.cadastroId || prevById?.cadastroId || prevByClient?.cadastroId || '',
    alerts: update.alerts || prevById?.alerts || prevByClient?.alerts,
  };
  if (merged.cadastroId) {
    store.cadastrosById[merged.cadastroId] = merged;
  }
  if (merged.clientId) {
    store.cadastrosByClientId[merged.clientId] = merged;
  }
  writeStore(store);
  return merged;
}

function saveContratoUpdateToStore(update: IdfaceContratoUpdate) {
  const store = readStore();
  const prevById = update.contratoId ? store.contratosById[update.contratoId] : undefined;
  const prevBySale = update.saleId ? store.contratosBySaleId[update.saleId] : undefined;
  const merged: IdfaceContratoUpdate = {
    ...(prevBySale || {}),
    ...(prevById || {}),
    ...update,
    ownerUid: update.ownerUid || prevById?.ownerUid || prevBySale?.ownerUid,
    saleId: update.saleId || prevById?.saleId || prevBySale?.saleId,
    contratoId: update.contratoId || prevById?.contratoId || prevBySale?.contratoId || '',
  };
  if (merged.contratoId) {
    store.contratosById[merged.contratoId] = merged;
  }
  if (merged.saleId) {
    store.contratosBySaleId[merged.saleId] = merged;
  }
  writeStore(store);
  return merged;
}

async function idfaceFetch(endpoint: string, init: RequestInit): Promise<any> {
  const apiKey = getIdfaceApiKey();
  let response: globalThis.Response;
  try {
    response = await fetch(`${IDFACE_API_BASE}${endpoint}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        ...(init.headers || {}),
      },
    });
  } catch (networkErr: any) {
    throw new HttpError(
      502,
      `Falha de conexão com a API do IDface: ${networkErr?.message || 'Erro de rede'}`
    );
  }

  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }

  if (!response.ok) {
    const rawMsg =
      json?.message ||
      json?.error ||
      json?.erro ||
      json?.detalhes ||
      json?.detail ||
      (typeof text === 'string' && text.trim() ? text.trim() : '');
    const errMsg = rawMsg
      ? `HTTP ${response.status} — ${String(rawMsg)}`
      : `HTTP ${response.status} — A API do IDface recusou a requisição.`;
    throw new HttpError(
      response.status >= 400 && response.status < 600 ? response.status : 502,
      errMsg,
      typeof text === 'string' && text.trim() ? text.trim().slice(0, 600) : undefined
    );
  }

  return json;
}

export async function criarCadastroIdface(
  ownerUid: string,
  body: Record<string, unknown>
): Promise<{
  ok: true;
  cadastro_id: string;
  link: string;
  status: string;
  referencia: string;
  validade_horas: number;
  expires_at?: string;
}> {
  const referencia =
    cleanStr(body.id || body.referencia, 128) ||
    `nx_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
  const nome = cleanStr(body.nome, 200);
  const cpf = cleanStr(body.cpf, 40);
  const telefone = cleanStr(body.telefone, 40);
  const email = cleanStr(body.email, 320);

  const rawHours = Number(body.validade_horas ?? body.validadeHoras ?? 72);
  const validadeHoras =
    Number.isFinite(rawHours) && rawHours >= 1 && rawHours <= 720 ? Math.round(rawHours) : 72;

  const payload: Record<string, unknown> = {
    referencia,
    validade_horas: validadeHoras,
    ...(nome ? { nome } : {}),
    ...(cpf ? { cpf } : {}),
    ...(telefone ? { telefone } : {}),
    ...(email ? { email } : {}),
    exigir: {
      endereco: true,
      renda: true,
    },
  };

  const apiData = await idfaceFetch('/cadastros', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const root = apiData?.data && typeof apiData.data === 'object' ? apiData.data : apiData;
  const cadastroId = cleanStr(root?.cadastro_id || root?.id || apiData?.cadastro_id, 128) || '';
  const link = cleanStr(root?.link || root?.url || apiData?.link || apiData?.url, 1024) || '';
  const status = normalizeIdfaceStatus(root?.status || apiData?.status, 'pendente');
  const expiresAt =
    cleanStr(root?.expira_em || root?.expires_at || apiData?.expira_em || apiData?.expires_at, 64) ||
    new Date(Date.now() + validadeHoras * 60 * 60 * 1000).toISOString();

  if (!cadastroId || !link) {
    throw new HttpError(
      502,
      'A API do IDface não retornou cadastro_id ou link válido na resposta.'
    );
  }

  saveCadastroUpdateToStore({
    cadastroId,
    clientId: referencia,
    referencia,
    ownerUid,
    status,
    ...(nome ? { name: nome } : {}),
    ...(cpf ? { cpf } : {}),
    ...(telefone ? { phone: telefone } : {}),
    ...(email ? { email } : {}),
    link,
    expiresAt,
    updatedAt: new Date().toISOString(),
  });

  return {
    ok: true,
    cadastro_id: cadastroId,
    link,
    status,
    referencia,
    validade_horas: validadeHoras,
    expires_at: expiresAt,
  };
}

export async function criarContratoIdface(
  ownerUid: string,
  body: Record<string, unknown>
): Promise<{
  ok: true;
  contrato_id: string;
  link: string;
  status: string;
}> {
  const referencia = cleanStr(body.referencia || body.id, 128);
  const titulo = cleanStr(body.titulo, 300);
  const rawConteudo = typeof body.conteudo === 'string' ? body.conteudo : '';
  const conteudo = sanitizeIdfaceHtml(rawConteudo);
  const cadastroId = cleanStr(body.cadastro_id, 128);

  if (!referencia) {
    throw new HttpError(400, 'ID da venda (referencia) é obrigatório.');
  }
  if (!titulo) {
    throw new HttpError(400, 'Título do contrato é obrigatório.');
  }
  if (!conteudo) {
    throw new HttpError(400, 'Conteúdo HTML do contrato é obrigatório.');
  }

  const payload: Record<string, unknown> = {
    referencia,
    titulo,
    conteudo,
    canal_codigo: 'nenhum',
  };

  if (cadastroId) {
    payload.cadastro_id = cadastroId;
  } else {
    const rawSigner = (body.signatario && typeof body.signatario === 'object'
      ? body.signatario
      : {}) as Record<string, unknown>;
    const signerNome = cleanStr(rawSigner.nome, 200);
    if (!signerNome) {
      throw new HttpError(
        400,
        'Informe o cadastro_id concluído ou os dados do signatário (nome obrigatório).'
      );
    }
    const signerCpf = cleanStr(rawSigner.cpf, 40);
    const signerTel = cleanStr(rawSigner.telefone, 40);
    const signerEmail = cleanStr(rawSigner.email, 320);

    payload.signatario = {
      nome: signerNome,
      ...(signerCpf ? { cpf: signerCpf } : {}),
      ...(signerTel ? { telefone: signerTel } : {}),
      ...(signerEmail ? { email: signerEmail } : {}),
    };
  }

  const apiData = await idfaceFetch('/contratos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const root = apiData?.data && typeof apiData.data === 'object' ? apiData.data : apiData;
  const contratoId = cleanStr(root?.contrato_id || root?.id || apiData?.contrato_id, 128) || '';
  const link = cleanStr(root?.link || root?.url || apiData?.link || apiData?.url, 1024) || '';
  const status = normalizeIdfaceStatus(root?.status || apiData?.status, 'pendente');

  if (!contratoId || !link) {
    throw new HttpError(502, 'A API do IDface não retornou contrato_id ou link válido.');
  }

  saveContratoUpdateToStore({
    contratoId,
    saleId: referencia,
    ownerUid,
    status,
    link,
    updatedAt: new Date().toISOString(),
  });

  return {
    ok: true,
    contrato_id: contratoId,
    link,
    status,
  };
}

export function verifyIdfaceWebhookSignature(
  signatureHeader: string | string[] | undefined,
  rawBody: string
): boolean {
  const { value: secret } = resolveWebhookSecretWithSource();
  if (!secret) {
    return false;
  }
  const headerStr = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  if (!headerStr) return false;

  const parts = headerStr.split(',');
  let timestamp = '';
  let v1 = '';
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k === 't') timestamp = v;
    else if (k === 'v1') v1 = v;
  }

  if (!timestamp || !/^\d+$/.test(timestamp)) return false;
  if (!v1 || !/^[0-9a-fA-F]{64}$/.test(v1)) return false;

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(v1.toLowerCase(), 'hex');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export async function processIdfaceWebhookEvent(payload: any): Promise<void> {
  const eventName = String(payload?.evento || payload?.event || payload?.tipo || '').trim();
  const root = payload?.data && typeof payload.data === 'object' ? payload.data : payload || {};

  if (eventName === 'cadastro.concluido' || eventName.startsWith('cadastro.')) {
    const cadastroId = cleanStr(
      root?.cadastro_id || payload?.cadastro_id || root?.id || payload?.id,
      128
    );
    const referencia = cleanStr(root?.referencia || payload?.referencia, 128);

    if (eventName === 'cadastro.concluido' && cadastroId && resolveApiKeyWithSource().value) {
      try {
        const fullCadastro = await idfaceFetch(`/cadastros/${encodeURIComponent(cadastroId)}`, {
          method: 'GET',
        });
        const normalized = extractCadastroNormalized(fullCadastro, {
          cadastroId,
          clientId: referencia,
          event: eventName,
        });
        saveCadastroUpdateToStore({
          ...normalized,
          status: normalized.status || 'concluido',
        });
        return;
      } catch (err) {
        console.error('Erro ao consultar GET /v1/cadastros no webhook IDface:', err);
      }
    }

    if (cadastroId || referencia) {
      const normalized = extractCadastroNormalized(payload, {
        cadastroId,
        clientId: referencia,
        event: eventName,
      });
      saveCadastroUpdateToStore(normalized);
    }
    return;
  }

  if (eventName.startsWith('contrato.')) {
    const contratoId = cleanStr(
      root?.contrato_id || payload?.contrato_id || root?.id || payload?.id,
      128
    );
    const referencia = cleanStr(root?.referencia || payload?.referencia, 128);
    if (contratoId || referencia) {
      let normalized = extractContratoNormalized(payload, {
        contratoId,
        saleId: referencia,
        event: eventName,
      });

      if (contratoId && resolveApiKeyWithSource().value) {
        try {
          const fullContrato = await idfaceFetch(`/contratos/${encodeURIComponent(contratoId)}`, {
            method: 'GET',
          });
          const fetched = extractContratoNormalized(fullContrato, {
            contratoId,
            saleId: referencia,
            event: eventName,
          });
          normalized = {
            ...fetched,
            status: normalized.status || fetched.status,
          };
        } catch {
          // Keep webhook payload if GET fails
        }
      }

      saveContratoUpdateToStore(normalized);
    }
  }
}

export async function syncIdfaceForUser(
  ownerUid: string,
  body: {
    cadastros?: Array<{ clientId?: string; cadastroId?: string }>;
    contratos?: Array<{ saleId?: string; contratoId?: string }>;
    forceRefresh?: boolean;
  }
): Promise<{
  ok: true;
  cadastros: IdfaceCadastroUpdate[];
  contratos: IdfaceContratoUpdate[];
  configStatus: IdfaceConfigStatus;
  syncError?: { statusCode: number; message: string };
}> {
  const reqCadastros = Array.isArray(body?.cadastros) ? body.cadastros : [];
  const reqContratos = Array.isArray(body?.contratos) ? body.contratos : [];
  const forceRefresh = Boolean(body?.forceRefresh);

  const clientIdsSet = new Set(reqCadastros.map((c) => cleanStr(c.clientId, 128)).filter(Boolean) as string[]);
  const cadastroIdsSet = new Set(
    reqCadastros.map((c) => cleanStr(c.cadastroId, 128)).filter(Boolean) as string[]
  );
  const saleIdsSet = new Set(reqContratos.map((s) => cleanStr(s.saleId, 128)).filter(Boolean) as string[]);
  const contratoIdsSet = new Set(
    reqContratos.map((s) => cleanStr(s.contratoId, 128)).filter(Boolean) as string[]
  );

  let syncError: { statusCode: number; message: string } | undefined;
  const hasApiKey = Boolean(resolveApiKeyWithSource().value);

  if (forceRefresh && !hasApiKey) {
    syncError = {
      statusCode: 503,
      message:
        'Chave IDFACE_API_KEY não configurada. Configure-a em Configurações > IDface para sincronizar com a API.',
    };
  }

  if (forceRefresh && hasApiKey) {
    for (const item of reqCadastros.slice(0, 30)) {
      const cadId = cleanStr(item.cadastroId, 128);
      const cliId = cleanStr(item.clientId, 128);
      if (!cadId) continue;
      try {
        const apiRes = await idfaceFetch(`/cadastros/${encodeURIComponent(cadId)}`, { method: 'GET' });
        const normalized = extractCadastroNormalized(apiRes, {
          cadastroId: cadId,
          clientId: cliId,
          ownerUid,
        });
        saveCadastroUpdateToStore(normalized);
      } catch (err: any) {
        if (!syncError) {
          syncError = {
            statusCode: err instanceof HttpError ? err.statusCode : 502,
            message: err?.message || `Erro ao consultar cadastro ${cadId} no IDface.`,
          };
        }
      }
    }

    for (const item of reqContratos.slice(0, 20)) {
      const contId = cleanStr(item.contratoId, 128);
      const sId = cleanStr(item.saleId, 128);
      if (!contId) continue;
      try {
        const apiRes = await idfaceFetch(`/contratos/${encodeURIComponent(contId)}`, { method: 'GET' });
        const normalized = extractContratoNormalized(apiRes, {
          contratoId: contId,
          saleId: sId,
          ownerUid,
        });
        saveContratoUpdateToStore(normalized);
      } catch (err: any) {
        if (!syncError) {
          syncError = {
            statusCode: err instanceof HttpError ? err.statusCode : 502,
            message: err?.message || `Erro ao consultar contrato ${contId} no IDface.`,
          };
        }
      }
    }
  }

  const latestStore = readStore();
  const matchedCadastrosMap = new Map<string, IdfaceCadastroUpdate>();
  for (const item of [
    ...Object.values(latestStore.cadastrosById),
    ...Object.values(latestStore.cadastrosByClientId),
  ]) {
    const ownedByCaller = item.ownerUid === ownerUid;
    const matchesKnownRef =
      (!item.ownerUid || item.ownerUid === ownerUid) &&
      ((item.clientId && clientIdsSet.has(item.clientId)) ||
        (item.cadastroId && cadastroIdsSet.has(item.cadastroId)));
    if (ownedByCaller || matchesKnownRef) {
      const dedupeKey = item.cadastroId || item.clientId || '';
      if (dedupeKey) {
        matchedCadastrosMap.set(dedupeKey, item);
      }
    }
  }

  const matchedContratosMap = new Map<string, IdfaceContratoUpdate>();
  for (const item of [
    ...Object.values(latestStore.contratosById),
    ...Object.values(latestStore.contratosBySaleId),
  ]) {
    const ownedByCaller = item.ownerUid === ownerUid;
    const matchesKnownRef =
      (!item.ownerUid || item.ownerUid === ownerUid) &&
      ((item.saleId && saleIdsSet.has(item.saleId)) ||
        (item.contratoId && contratoIdsSet.has(item.contratoId)));
    if (ownedByCaller || matchesKnownRef) {
      const dedupeKey = item.contratoId || item.saleId || '';
      if (dedupeKey) {
        matchedContratosMap.set(dedupeKey, item);
      }
    }
  }

  return {
    ok: true,
    cadastros: Array.from(matchedCadastrosMap.values()),
    contratos: Array.from(matchedContratosMap.values()),
    configStatus: getIdfaceConfigStatus(),
    ...(syncError ? { syncError } : {}),
  };
}
