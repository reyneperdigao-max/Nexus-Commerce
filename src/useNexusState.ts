import { useState, useEffect, useCallback, useRef } from 'react';
import { type User, sendEmailVerification } from 'firebase/auth';
import {
  Client,
  Product,
  Sale,
  SaleType,
  CardDownPaymentMethod,
  Installment,
  Settings,
  Closing,
  SignatureAudit,
  IdfaceRegistration,
} from './types';
import {
  db,
  auth,
  handleFirestoreError,
  OperationType,
  cleanData,
  isPrincipalOwnerEmail,
  PRINCIPAL_OWNER_EMAIL,
} from './lib/firebase';
import { getLocalDateString, parseDateSafe, extractDueDay } from './lib/dateUtils';
import {
  buildCleanContractHtmlForIdface,
  createIdfaceCadastro,
  createIdfaceContrato,
  fetchIdfaceConfigStatus,
  IdfaceConfigStatus,
  IdfaceHttpError,
  isIdfaceCadastroConcluded,
  syncIdfaceUpdates,
} from './lib/idfaceClient';
import {
  collection,
  onSnapshot,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  deleteDoc,
  updateDoc,
  deleteField,
  writeBatch,
  query,
  where,
} from 'firebase/firestore';

export interface MigrationState {
  status: 'idle' | 'migrating' | 'completed' | 'needs_verification' | 'error';
  counts?: {
    products: number;
    sales: number;
    installments: number;
    closings: number;
  };
  errorMessage?: string;
}

const DEFAULT_WHATSAPP_TEMPLATE =
  'Olá, {cliente}! Passando para lembrar que a sua parcela {parcela} do produto {produto} no valor de {valor} vence em {vencimento}.\n\nPara facilitar o pagamento, você pode utilizar a chave Pix abaixo:\nChave Pix: {chave_pix}\nBeneficiário: {nome_pix}\n\nSe tiver qualquer dúvida, fique à vontade para falar conosco!';

function buildDefaultSettings(user: User | null): Settings {
  const isOwner = isPrincipalOwnerEmail(user?.email);
  const displayName = isOwner
    ? 'EDIEIK BRENO'
    : user?.displayName?.trim() || user?.email?.split('@')[0] || 'Operador';
  const email = user?.email || (isOwner ? PRINCIPAL_OWNER_EMAIL : '');

  return {
    userName: displayName,
    userRole: isOwner ? 'CEO / Diretor Comercial' : 'Administrador',
    userFunction: isOwner ? 'Vendas & Negócios' : 'Gestão Comercial',
    userEmail: email,
    pixName: '',
    pixKey: '',
    pixType: 'Pix',
    companyName: 'Nexus Commerce',
    companyDocument: '',
    companyPhone: '',
    companyAddress: '',
    city: '',
    currency: 'BRL',
    language: 'pt-BR',
    theme: 'dark',
    whatsappTemplate: DEFAULT_WHATSAPP_TEMPLATE,
    currentOperator: 'operator1',
    capitalSyncV2: true,
    op1Name: displayName,
    op1Role: isOwner ? 'Diretor Comercial' : 'Administrador',
    op1Function: isOwner ? 'Vendas & Negócios' : 'Gestão Comercial',
    op1Email: email,
    op1PixName: '',
    op1PixKey: '',
    op1PixType: 'Pix',
    op2Name: 'Operador 2',
    op2Role: 'Financeiro',
    op2Function: 'Controle de Recebimentos',
    op2Email: '',
    op2PixName: '',
    op2PixKey: '',
    op2PixType: 'Pix',
  };
}

const loadUserCached = <T>(uid: string | undefined, key: string, fallback: T): T => {
  if (!uid || typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(`nexus_cache_u_${uid}_${key}`);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn(`Failed to parse cache for ${key}`, e);
  }
  return fallback;
};

const saveUserCached = (uid: string | undefined, key: string, data: any) => {
  if (!uid || typeof window === 'undefined') return;
  try {
    localStorage.setItem(`nexus_cache_u_${uid}_${key}`, JSON.stringify(data));
  } catch {}
};

const loadLegacyLocalCached = <T>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(`nexus_cache_${key}`);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {}
  return fallback;
};

function sanitizeProductForFirestore(raw: any, id: string): Product {
  const status: 'Disponivel' | 'Vendido' = raw?.status === 'Vendido' ? 'Vendido' : 'Disponivel';
  const cleanImei = typeof raw?.imei === 'string' && raw.imei.trim() ? raw.imei.trim().slice(0, 64) : undefined;
  const cleanColor = typeof raw?.color === 'string' && raw.color.trim() ? raw.color.trim().slice(0, 80) : undefined;
  return cleanData({
    id,
    name: String(raw?.name || 'Produto').slice(0, 200),
    color: cleanColor,
    category: String(raw?.category || 'Geral').slice(0, 120),
    imei: cleanImei,
    photo: typeof raw?.photo === 'string' && raw.photo.length <= 750000 ? raw.photo : undefined,
    cost: Number.isFinite(Number(raw?.cost)) ? Number(raw.cost) : 0,
    sale: Number.isFinite(Number(raw?.sale)) ? Number(raw.sale) : 0,
    quantity: Number.isFinite(Number(raw?.quantity)) ? Number(raw.quantity) : 1,
    status,
    createdAt: String(raw?.createdAt || new Date().toISOString()).slice(0, 64),
  });
}

function sanitizeSignatureAudit(sig: any): SignatureAudit | undefined {
  if (!sig || typeof sig !== 'object') return undefined;
  return cleanData({
    signed: Boolean(sig.signed),
    signatureImage:
      typeof sig.signatureImage === 'string' && sig.signatureImage.length <= 900000
        ? sig.signatureImage
        : undefined,
    signedAt: sig.signedAt ? String(sig.signedAt).slice(0, 64) : undefined,
    signedAtFormatted: sig.signedAtFormatted ? String(sig.signedAtFormatted).slice(0, 80) : undefined,
    signerName: sig.signerName ? String(sig.signerName).slice(0, 200) : undefined,
    signerCpf: sig.signerCpf ? String(sig.signerCpf).slice(0, 40) : undefined,
    signerIp: sig.signerIp ? String(sig.signerIp).slice(0, 128) : undefined,
    signerUserAgent: sig.signerUserAgent ? String(sig.signerUserAgent).slice(0, 1024) : undefined,
    signatureHash: sig.signatureHash ? String(sig.signatureHash).slice(0, 128) : undefined,
    acceptedTerms: typeof sig.acceptedTerms === 'boolean' ? sig.acceptedTerms : undefined,
    authMethod: sig.authMethod ? String(sig.authMethod).slice(0, 300) : undefined,
  });
}

function sanitizeClientForFirestore(raw: any, id: string): Client {
  const cleanStr = (val: any, max: number) =>
    val !== undefined && val !== null && String(val).trim()
      ? String(val).trim().slice(0, max)
      : undefined;
  const cleanAttachment = (val: any) =>
    typeof val === 'string' && val.startsWith('data:image/') && val.length <= 250000
      ? val
      : undefined;

  return cleanData({
    id,
    name: String(raw?.name || 'Cliente').trim().slice(0, 200) || 'Cliente',
    cpf: cleanStr(raw?.cpf, 40),
    rg: cleanStr(raw?.rg, 40),
    phone: String(raw?.phone || '').trim().slice(0, 40),
    email: cleanStr(raw?.email, 320),
    address: cleanStr(raw?.address, 400),
    income: cleanStr(raw?.income, 120),
    notes: cleanStr(raw?.notes, 1000),
    documentFront: cleanAttachment(raw?.documentFront),
    documentBack: cleanAttachment(raw?.documentBack),
    deliveryProof: cleanAttachment(raw?.deliveryProof),
    idfaceCadastroId: cleanStr(raw?.idfaceCadastroId, 128),
    idfaceCadastroLink: cleanStr(raw?.idfaceCadastroLink, 1024),
    idfaceStatus: cleanStr(raw?.idfaceStatus, 64),
    idfaceFaceScore:
      raw?.idfaceFaceScore !== undefined && Number.isFinite(Number(raw?.idfaceFaceScore))
        ? Number(raw.idfaceFaceScore)
        : undefined,
    idfaceUpdatedAt: cleanStr(raw?.idfaceUpdatedAt, 64),
    createdAt: String(raw?.createdAt || new Date().toISOString()).slice(0, 64),
    updatedAt: cleanStr(raw?.updatedAt, 64),
  }) as Client;
}

function sanitizeIdfaceRegistrationForFirestore(raw: any, id: string): IdfaceRegistration {
  const cleanStr = (val: any, max: number) =>
    val !== undefined && val !== null && String(val).trim()
      ? String(val).trim().slice(0, max)
      : undefined;

  const rawApproval = raw?.approvalStatus;
  const approvalStatus: 'pendente' | 'aprovado' | 'recusado' =
    rawApproval === 'aprovado' || rawApproval === 'recusado' ? rawApproval : 'pendente';

  const alerts = Array.isArray(raw?.alerts)
    ? raw.alerts
        .map((a: unknown) => cleanStr(a, 200))
        .filter((a: string | undefined): a is string => Boolean(a))
        .slice(0, 20)
    : undefined;

  return cleanData({
    id,
    cadastroId: String(raw?.cadastroId || id).trim().slice(0, 128),
    referencia: cleanStr(raw?.referencia, 128),
    link: String(raw?.link || '').trim().slice(0, 1024),
    verificationStatus: String(raw?.verificationStatus || 'pendente').trim().slice(0, 64),
    approvalStatus,
    name: cleanStr(raw?.name, 200),
    cpf: cleanStr(raw?.cpf, 40),
    rg: cleanStr(raw?.rg, 40),
    phone: cleanStr(raw?.phone, 40),
    email: cleanStr(raw?.email, 320),
    address: cleanStr(raw?.address, 400),
    income: cleanStr(raw?.income, 120),
    faceScore:
      raw?.faceScore !== undefined && Number.isFinite(Number(raw?.faceScore))
        ? Number(raw.faceScore)
        : undefined,
    alerts: alerts && alerts.length > 0 ? alerts : undefined,
    expiresAt: cleanStr(raw?.expiresAt, 64),
    approvedClientId: cleanStr(raw?.approvedClientId, 128),
    approvedAt: cleanStr(raw?.approvedAt, 64),
    rejectedAt: cleanStr(raw?.rejectedAt, 64),
    createdAt: String(raw?.createdAt || new Date().toISOString()).slice(0, 64),
    updatedAt: cleanStr(raw?.updatedAt, 64),
  }) as IdfaceRegistration;
}

function sanitizeSaleForFirestore(raw: any, id: string): Sale {
  const status: 'Ativa' | 'Liquidada' = raw?.status === 'Liquidada' ? 'Liquidada' : 'Ativa';
  const cleanImei =
    typeof raw?.productImei === 'string' && raw.productImei.trim()
      ? raw.productImei.trim().slice(0, 64)
      : undefined;
  const cleanColor =
    typeof raw?.productColor === 'string' && raw.productColor.trim()
      ? raw.productColor.trim().slice(0, 80)
      : undefined;
  const rawSaleType = raw?.saleType;
  const saleType: SaleType | undefined =
    rawSaleType === 'pix' || rawSaleType === 'credit_card' || rawSaleType === 'crediario'
      ? rawSaleType
      : undefined;

  return cleanData({
    id,
    productId: String(raw?.productId || '').slice(0, 128),
    productName: String(raw?.productName || 'Produto Comercial').slice(0, 200),
    productColor: cleanColor,
    productImei: cleanImei,
    saleType,
    clientId:
      typeof raw?.clientId === 'string' && raw.clientId.trim()
        ? raw.clientId.trim().slice(0, 128)
        : undefined,
    client: String(raw?.client || 'Cliente').slice(0, 200),
    clientPhone: String(raw?.clientPhone || '').slice(0, 40),
    clientCpf: raw?.clientCpf !== undefined ? String(raw.clientCpf).slice(0, 40) : undefined,
    clientRg:
      raw?.clientRg !== undefined && String(raw.clientRg).trim()
        ? String(raw.clientRg).trim().slice(0, 40)
        : undefined,
    clientAddress: raw?.clientAddress !== undefined ? String(raw.clientAddress).slice(0, 400) : undefined,
    total: Number.isFinite(Number(raw?.total)) ? Number(raw.total) : 0,
    downPayment: Number.isFinite(Number(raw?.downPayment)) ? Number(raw.downPayment) : 0,
    profit: Number.isFinite(Number(raw?.profit)) ? Number(raw.profit) : 0,
    installmentsCount: Number.isFinite(Number(raw?.installmentsCount)) ? Number(raw.installmentsCount) : 1,
    installmentValue: Number.isFinite(Number(raw?.installmentValue)) ? Number(raw.installmentValue) : 0,
    date: String(raw?.date || getLocalDateString()).slice(0, 64),
    status,
    createdAt: String(raw?.createdAt || new Date().toISOString()).slice(0, 64),
    isInterestOnly: typeof raw?.isInterestOnly === 'boolean' ? raw.isInterestOnly : undefined,
    interestRate: Number.isFinite(Number(raw?.interestRate)) ? Number(raw.interestRate) : undefined,
    costPrice: Number.isFinite(Number(raw?.costPrice)) ? Number(raw.costPrice) : undefined,
    sellerName: raw?.sellerName ? String(raw.sellerName).slice(0, 200) : undefined,
    paymentConfirmed: typeof raw?.paymentConfirmed === 'boolean' ? raw.paymentConfirmed : undefined,
    warrantyText:
      raw?.warrantyText !== undefined && String(raw.warrantyText).trim()
        ? String(raw.warrantyText).trim().slice(0, 200)
        : undefined,
    deviceBasePrice: Number.isFinite(Number(raw?.deviceBasePrice)) ? Number(raw.deviceBasePrice) : undefined,
    cardInstallments: Number.isFinite(Number(raw?.cardInstallments)) ? Number(raw.cardInstallments) : undefined,
    cardInstallmentValue: Number.isFinite(Number(raw?.cardInstallmentValue))
      ? Number(raw.cardInstallmentValue)
      : undefined,
    cardTotalCharged: Number.isFinite(Number(raw?.cardTotalCharged)) ? Number(raw.cardTotalCharged) : undefined,
    cardDownPaymentMethod:
      raw?.cardDownPaymentMethod === 'Pix' ||
      raw?.cardDownPaymentMethod === 'Dinheiro' ||
      raw?.cardDownPaymentMethod === 'Outro'
        ? raw.cardDownPaymentMethod
        : undefined,
    cardFinancedAmount: Number.isFinite(Number(raw?.cardFinancedAmount)) ? Number(raw.cardFinancedAmount) : undefined,
    isSigned: typeof raw?.isSigned === 'boolean' ? raw.isSigned : undefined,
    signatureImage:
      typeof raw?.signatureImage === 'string' && raw.signatureImage.length <= 900000
        ? raw.signatureImage
        : undefined,
    signedAt: raw?.signedAt ? String(raw.signedAt).slice(0, 64) : undefined,
    signerIp: raw?.signerIp ? String(raw.signerIp).slice(0, 128) : undefined,
    signerUserAgent: raw?.signerUserAgent ? String(raw.signerUserAgent).slice(0, 1024) : undefined,
    signatureHash: raw?.signatureHash ? String(raw.signatureHash).slice(0, 128) : undefined,
    signature: sanitizeSignatureAudit(raw?.signature),
    idfaceContratoId:
      typeof raw?.idfaceContratoId === 'string' && raw.idfaceContratoId.trim()
        ? raw.idfaceContratoId.trim().slice(0, 128)
        : undefined,
    idfaceContratoLink:
      typeof raw?.idfaceContratoLink === 'string' && raw.idfaceContratoLink.trim()
        ? raw.idfaceContratoLink.trim().slice(0, 1024)
        : undefined,
    idfaceStatus:
      typeof raw?.idfaceStatus === 'string' && raw.idfaceStatus.trim()
        ? raw.idfaceStatus.trim().slice(0, 64)
        : undefined,
    idfaceUpdatedAt:
      typeof raw?.idfaceUpdatedAt === 'string' && raw.idfaceUpdatedAt.trim()
        ? raw.idfaceUpdatedAt.trim().slice(0, 64)
        : undefined,
  });
}

function sanitizeInstallmentForFirestore(raw: any, id: string): Installment {
  const status: 'Pendente' | 'Pago' = raw?.status === 'Pago' ? 'Pago' : 'Pendente';
  return cleanData({
    id,
    saleId: String(raw?.saleId || '').slice(0, 128),
    client: String(raw?.client || 'Cliente').slice(0, 200),
    productName: String(raw?.productName || 'Produto').slice(0, 200),
    number: Number.isFinite(Number(raw?.number)) ? Number(raw.number) : 1,
    total: Number.isFinite(Number(raw?.total)) ? Number(raw.total) : 1,
    value: Number.isFinite(Number(raw?.value)) ? Number(raw.value) : 0,
    dueDate: String(raw?.dueDate || new Date().toISOString()).slice(0, 64),
    status,
    paidAt: raw?.paidAt ? String(raw.paidAt).slice(0, 64) : undefined,
    paymentMethod: raw?.paymentMethod ? String(raw.paymentMethod).slice(0, 80) : undefined,
    originalValue: Number.isFinite(Number(raw?.originalValue)) ? Number(raw.originalValue) : undefined,
    discountPercentage: Number.isFinite(Number(raw?.discountPercentage)) ? Number(raw.discountPercentage) : undefined,
    discountAmount: Number.isFinite(Number(raw?.discountAmount)) ? Number(raw.discountAmount) : undefined,
    isAdvanced: typeof raw?.isAdvanced === 'boolean' ? raw.isAdvanced : undefined,
  });
}

function sanitizeClosingForFirestore(raw: any, id: string): Closing {
  const optFinite = (val: any) =>
    val !== undefined && val !== null && val !== '' && Number.isFinite(Number(val))
      ? Number(val)
      : undefined;

  return cleanData({
    id,
    closedAt: String(raw?.closedAt || new Date().toISOString()).slice(0, 64),
    periodName: String(raw?.periodName || 'Fechamento').slice(0, 200),
    profit: Number.isFinite(Number(raw?.profit)) ? Number(raw.profit) : 0,
    totalSales: Number.isFinite(Number(raw?.totalSales)) ? Number(raw.totalSales) : 0,
    salesCount: Number.isFinite(Number(raw?.salesCount)) ? Number(raw.salesCount) : 0,
    revenue: optFinite(raw?.revenue),
    capitalRecovery: optFinite(raw?.capitalRecovery),
    netProfit: optFinite(raw?.netProfit),
    averageTicket: optFinite(raw?.averageTicket),
    entriesTotal: optFinite(raw?.entriesTotal),
    installmentsTotal: optFinite(raw?.installmentsTotal),
    pendingOverdueAmount: optFinite(raw?.pendingOverdueAmount),
    pendingOverdueCount: optFinite(raw?.pendingOverdueCount),
  });
}

function sanitizeSettingsForFirestore(raw: any): Settings {
  return cleanData({
    userName: raw?.userName !== undefined ? String(raw.userName).slice(0, 200) : undefined,
    userRole: raw?.userRole !== undefined ? String(raw.userRole).slice(0, 120) : undefined,
    userFunction: raw?.userFunction !== undefined ? String(raw.userFunction).slice(0, 120) : undefined,
    userEmail: raw?.userEmail !== undefined ? String(raw.userEmail).slice(0, 320) : undefined,
    profilePhoto:
      typeof raw?.profilePhoto === 'string' && raw.profilePhoto.length <= 750000
        ? raw.profilePhoto
        : undefined,
    pixName: raw?.pixName !== undefined ? String(raw.pixName).slice(0, 200) : undefined,
    pixKey: raw?.pixKey !== undefined ? String(raw.pixKey).slice(0, 200) : undefined,
    pixType: raw?.pixType !== undefined ? String(raw.pixType).slice(0, 60) : undefined,
    companyName: raw?.companyName !== undefined ? String(raw.companyName).slice(0, 200) : undefined,
    companyDocument: raw?.companyDocument !== undefined ? String(raw.companyDocument).slice(0, 80) : undefined,
    companyPhone: raw?.companyPhone !== undefined ? String(raw.companyPhone).slice(0, 60) : undefined,
    companyAddress: raw?.companyAddress !== undefined ? String(raw.companyAddress).slice(0, 400) : undefined,
    city: raw?.city !== undefined ? String(raw.city).slice(0, 120) : undefined,
    currency: raw?.currency !== undefined ? String(raw.currency).slice(0, 16) : undefined,
    language: raw?.language !== undefined ? String(raw.language).slice(0, 16) : undefined,
    theme: raw?.theme === 'light' ? 'light' : 'dark',
    whatsappTemplate: raw?.whatsappTemplate !== undefined ? String(raw.whatsappTemplate).slice(0, 4000) : undefined,
    currentOperator: raw?.currentOperator === 'operator2' ? 'operator2' : 'operator1',
    capitalSyncV2: typeof raw?.capitalSyncV2 === 'boolean' ? raw.capitalSyncV2 : undefined,
    idfaceStoreLink:
      typeof raw?.idfaceStoreLink === 'string' && raw.idfaceStoreLink.trim()
        ? raw.idfaceStoreLink.trim().slice(0, 1024)
        : undefined,
    op1Name: raw?.op1Name !== undefined ? String(raw.op1Name).slice(0, 200) : undefined,
    op1Role: raw?.op1Role !== undefined ? String(raw.op1Role).slice(0, 120) : undefined,
    op1Function: raw?.op1Function !== undefined ? String(raw.op1Function).slice(0, 120) : undefined,
    op1Email: raw?.op1Email !== undefined ? String(raw.op1Email).slice(0, 320) : undefined,
    op1Photo:
      typeof raw?.op1Photo === 'string' && raw.op1Photo.length <= 750000 ? raw.op1Photo : undefined,
    op1PixName: raw?.op1PixName !== undefined ? String(raw.op1PixName).slice(0, 200) : undefined,
    op1PixKey: raw?.op1PixKey !== undefined ? String(raw.op1PixKey).slice(0, 200) : undefined,
    op1PixType: raw?.op1PixType !== undefined ? String(raw.op1PixType).slice(0, 60) : undefined,
    op2Name: raw?.op2Name !== undefined ? String(raw.op2Name).slice(0, 200) : undefined,
    op2Role: raw?.op2Role !== undefined ? String(raw.op2Role).slice(0, 120) : undefined,
    op2Function: raw?.op2Function !== undefined ? String(raw.op2Function).slice(0, 120) : undefined,
    op2Email: raw?.op2Email !== undefined ? String(raw.op2Email).slice(0, 320) : undefined,
    op2Photo:
      typeof raw?.op2Photo === 'string' && raw.op2Photo.length <= 750000 ? raw.op2Photo : undefined,
    op2PixName: raw?.op2PixName !== undefined ? String(raw.op2PixName).slice(0, 200) : undefined,
    op2PixKey: raw?.op2PixKey !== undefined ? String(raw.op2PixKey).slice(0, 200) : undefined,
    op2PixType: raw?.op2PixType !== undefined ? String(raw.op2PixType).slice(0, 60) : undefined,
  }) as Settings;
}

function buildPublicContractPayload(
  sale: Sale,
  ownerUid: string,
  settings: Settings,
  firstDueDate?: string
) {
  const effectiveDueDate = firstDueDate || sale.date || sale.createdAt;
  const dueDay = effectiveDueDate ? extractDueDay(effectiveDueDate) : '—';
  return cleanData({
    saleId: sale.id,
    ownerUid,
    productName: String(sale.productName || 'Produto Comercial').slice(0, 200),
    productColor:
      typeof sale.productColor === 'string' && sale.productColor.trim()
        ? sale.productColor.trim().slice(0, 80)
        : undefined,
    productImei:
      typeof sale.productImei === 'string' && sale.productImei.trim()
        ? sale.productImei.trim().slice(0, 64)
        : undefined,
    client: String(sale.client || 'Cliente').slice(0, 200),
    clientPhone: sale.clientPhone ? String(sale.clientPhone).slice(0, 40) : undefined,
    clientCpf: sale.clientCpf ? String(sale.clientCpf).slice(0, 40) : undefined,
    clientRg:
      sale.clientRg && String(sale.clientRg).trim()
        ? String(sale.clientRg).trim().slice(0, 40)
        : undefined,
    clientAddress: sale.clientAddress ? String(sale.clientAddress).slice(0, 400) : undefined,
    total: Number.isFinite(Number(sale.total)) ? Number(sale.total) : 0,
    downPayment: Number.isFinite(Number(sale.downPayment)) ? Number(sale.downPayment) : 0,
    installmentsCount: Number.isFinite(Number(sale.installmentsCount)) ? Number(sale.installmentsCount) : 1,
    installmentValue: Number.isFinite(Number(sale.installmentValue)) ? Number(sale.installmentValue) : 0,
    date: String(sale.date || getLocalDateString()).slice(0, 64),
    firstDueDate: effectiveDueDate ? String(effectiveDueDate).slice(0, 64) : undefined,
    dueDay: String(dueDay || '—').slice(0, 16),
    status: sale.status === 'Liquidada' ? 'Liquidada' : 'Ativa',
    createdAt: String(sale.createdAt || new Date().toISOString()).slice(0, 64),
    isInterestOnly: typeof sale.isInterestOnly === 'boolean' ? sale.isInterestOnly : undefined,
    interestRate: Number.isFinite(Number(sale.interestRate)) ? Number(sale.interestRate) : undefined,
    sellerName: sale.sellerName ? String(sale.sellerName).slice(0, 200) : undefined,
    companyName: settings.companyName ? String(settings.companyName).slice(0, 200) : 'Nexus Commerce',
    companyDocument: settings.companyDocument ? String(settings.companyDocument).slice(0, 80) : undefined,
    companyPhone: settings.companyPhone ? String(settings.companyPhone).slice(0, 60) : undefined,
    companyAddress: settings.companyAddress ? String(settings.companyAddress).slice(0, 400) : undefined,
    isSigned: Boolean(sale.isSigned || sale.signature?.signed),
    signatureImage:
      typeof (sale.signatureImage || sale.signature?.signatureImage) === 'string' &&
      String(sale.signatureImage || sale.signature?.signatureImage).length <= 900000
        ? sale.signatureImage || sale.signature?.signatureImage
        : undefined,
    signedAt: sale.signedAt || sale.signature?.signedAt ? String(sale.signedAt || sale.signature?.signedAt).slice(0, 64) : undefined,
    signerIp: sale.signerIp || sale.signature?.signerIp ? String(sale.signerIp || sale.signature?.signerIp).slice(0, 128) : undefined,
    signerUserAgent:
      sale.signerUserAgent || sale.signature?.signerUserAgent
        ? String(sale.signerUserAgent || sale.signature?.signerUserAgent).slice(0, 1024)
        : undefined,
    signatureHash:
      sale.signatureHash || sale.signature?.signatureHash
        ? String(sale.signatureHash || sale.signature?.signatureHash).slice(0, 128)
        : undefined,
    signature: sanitizeSignatureAudit(sale.signature),
    updatedAt: new Date().toISOString(),
  });
}

function extractSignaturePayloadFromPublic(pub: any): Partial<Sale> | null {
  if (!pub || typeof pub !== 'object') return null;
  const sigObj = pub.signature && typeof pub.signature === 'object' ? pub.signature : undefined;
  const sigImage =
    typeof (pub.signatureImage || sigObj?.signatureImage) === 'string' &&
    String(pub.signatureImage || sigObj?.signatureImage).length <= 900000
      ? pub.signatureImage || sigObj?.signatureImage
      : undefined;
  const isPubSigned = Boolean(pub.isSigned || sigObj?.signed || sigImage);
  if (!isPubSigned) return null;

  const signedAt = pub.signedAt || sigObj?.signedAt;
  const signerIp = pub.signerIp || sigObj?.signerIp;
  const signerUserAgent = pub.signerUserAgent || sigObj?.signerUserAgent;
  const signatureHash = pub.signatureHash || sigObj?.signatureHash;

  const normalizedAudit = sanitizeSignatureAudit({
    ...(sigObj || {}),
    signed: true,
    signatureImage: sigImage,
    signedAt,
    signerIp,
    signerUserAgent,
    signatureHash,
    signerName: sigObj?.signerName || pub.client,
    signerCpf: sigObj?.signerCpf || pub.clientCpf,
  });

  return cleanData({
    isSigned: true,
    signature: normalizedAudit,
    signatureImage: normalizedAudit?.signatureImage,
    signedAt: normalizedAudit?.signedAt,
    signerIp: normalizedAudit?.signerIp,
    signerUserAgent: normalizedAudit?.signerUserAgent,
    signatureHash: normalizedAudit?.signatureHash,
  });
}

function hasCompleteSignature(sale: Partial<Sale> | undefined): boolean {
  if (!sale) return false;
  const hasSignedFlag = Boolean(sale.isSigned || sale.signature?.signed);
  const hasImg = Boolean(sale.signatureImage || sale.signature?.signatureImage);
  return hasSignedFlag && hasImg;
}

async function commitBatchedWrites(
  operations: Array<{ ref: any; data: any; merge?: boolean }>
) {
  const CHUNK_SIZE = 350;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((op) => {
      if (op.merge) {
        batch.set(op.ref, op.data, { merge: true });
      } else {
        batch.set(op.ref, op.data);
      }
    });
    await batch.commit();
  }
}

export function useNexusState(user: User | null) {
  const uid = user?.uid;

  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [idfaceRegistrations, setIdfaceRegistrations] = useState<IdfaceRegistration[]>([]);
  const [idfaceConfigStatus, setIdfaceConfigStatus] = useState<IdfaceConfigStatus | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [closings, setClosings] = useState<Closing[]>([]);
  const [settings, setSettings] = useState<Settings>(() => buildDefaultSettings(null));
  const [migrationState, setMigrationState] = useState<MigrationState>({ status: 'idle' });

  const migrationRunningRef = useRef(false);
  const syncedPublicIdsRef = useRef<Set<string>>(new Set());
  const checkedPublicSigIdsRef = useRef<Set<string>>(new Set());
  const publicSignaturesRef = useRef<Map<string, Partial<Sale>>>(new Map());
  const clientsRef = useRef<Client[]>(clients);
  const idfaceRegistrationsRef = useRef<IdfaceRegistration[]>(idfaceRegistrations);
  const salesRef = useRef<Sale[]>(sales);
  const installmentsRef = useRef<Installment[]>(installments);
  const settingsRef = useRef<Settings>(settings);
  const lastIdfaceSyncAtRef = useRef<number>(0);
  const lastAutoSyncUidRef = useRef<string | null>(null);

  useEffect(() => {
    clientsRef.current = clients;
  }, [clients]);

  useEffect(() => {
    idfaceRegistrationsRef.current = idfaceRegistrations;
  }, [idfaceRegistrations]);

  useEffect(() => {
    salesRef.current = sales;
  }, [sales]);

  useEffect(() => {
    installmentsRef.current = installments;
  }, [installments]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const mergeSettingsWithDefaults = useCallback(
    (rawSettings: Partial<Settings>, targetUser: User): Settings => {
      const defaults = buildDefaultSettings(targetUser);
      const isOwner = isPrincipalOwnerEmail(targetUser.email);
      const currentOperator = rawSettings.currentOperator || 'operator1';

      const rawOp1 = rawSettings.op1Name ?? rawSettings.userName;
      const op1Name =
        rawOp1 && rawOp1.toLowerCase() !== 'nexus commerce' && rawOp1.toLowerCase() !== 'empresa'
          ? rawOp1
          : defaults.op1Name || defaults.userName;

      const op1Role = rawSettings.op1Role ?? rawSettings.userRole ?? defaults.op1Role ?? 'Administrador';
      const op1Function =
        rawSettings.op1Function ?? rawSettings.userFunction ?? defaults.op1Function ?? 'Gestão Comercial';
      const op1Email =
        rawSettings.op1Email ?? rawSettings.userEmail ?? targetUser.email ?? defaults.op1Email ?? '';
      const op1Photo = rawSettings.op1Photo ?? rawSettings.profilePhoto;
      const op1PixName = rawSettings.op1PixName ?? rawSettings.pixName ?? '';
      const op1PixKey = rawSettings.op1PixKey ?? rawSettings.pixKey ?? '';
      const op1PixType = rawSettings.op1PixType ?? rawSettings.pixType ?? 'Pix';

      const op2Name = rawSettings.op2Name ?? (isOwner ? 'Operador 2' : 'Operador 2');
      const op2Role = rawSettings.op2Role ?? (isOwner ? 'Diretor' : 'Financeiro');
      const op2Function = rawSettings.op2Function ?? 'Controle de Recebimentos';
      const op2Email = rawSettings.op2Email ?? '';
      const op2Photo = rawSettings.op2Photo;
      const op2PixName = rawSettings.op2PixName ?? '';
      const op2PixKey = rawSettings.op2PixKey ?? '';
      const op2PixType = rawSettings.op2PixType ?? 'Pix';

      const activeName = currentOperator === 'operator2' ? op2Name : op1Name;
      const activeRole = currentOperator === 'operator2' ? op2Role : op1Role;
      const activeFunction = currentOperator === 'operator2' ? op2Function : op1Function;
      const activeEmail = currentOperator === 'operator2' ? op2Email : op1Email;
      const activePhoto = currentOperator === 'operator2' ? op2Photo : op1Photo;
      const activePixName = currentOperator === 'operator2' ? op2PixName : op1PixName;
      const activePixKey = currentOperator === 'operator2' ? op2PixKey : op1PixKey;
      const activePixType = currentOperator === 'operator2' ? op2PixType : op1PixType;

      return {
        ...defaults,
        ...rawSettings,
        currentOperator,
        userName: activeName,
        userRole: activeRole,
        userFunction: activeFunction,
        userEmail: activeEmail,
        profilePhoto: activePhoto,
        pixName: activePixName,
        pixKey: activePixKey,
        pixType: activePixType,
        op1Name,
        op1Role,
        op1Function,
        op1Email,
        op1Photo,
        op1PixName,
        op1PixKey,
        op1PixType,
        op2Name,
        op2Role,
        op2Function,
        op2Email,
        op2Photo,
        op2PixName,
        op2PixKey,
        op2PixType,
      };
    },
    []
  );

  // One-time idempotent legacy migration exclusively for nexuscommercevendas@gmail.com
  const runPrincipalOwnerMigration = useCallback(async (targetUser: User) => {
    if (!isPrincipalOwnerEmail(targetUser.email) || migrationRunningRef.current) return;
    migrationRunningRef.current = true;

    try {
      const targetUid = targetUser.uid;
      const migrationRef = doc(db, 'users', targetUid, 'settings', 'migration');
      const migrationSnap = await getDoc(migrationRef);

      if (migrationSnap.exists() && migrationSnap.data()?.completed === true) {
        setMigrationState({
          status: 'completed',
          counts: migrationSnap.data()?.counts,
        });
        return;
      }

      // Ensure fresh auth token claim (e.g. after verifying email)
      try {
        await targetUser.reload();
        await targetUser.getIdToken(true);
      } catch {}

      const refreshedUser = auth.currentUser || targetUser;
      if (!refreshedUser.emailVerified) {
        setMigrationState({ status: 'needs_verification' });
        const sessionKey = `nexus_verif_sent_${targetUid}`;
        try {
          if (!sessionStorage.getItem(sessionKey)) {
            sessionStorage.setItem(sessionKey, '1');
            await sendEmailVerification(refreshedUser).catch(() => {});
          }
        } catch {}
        return;
      }

      setMigrationState({ status: 'migrating' });

      // Read legacy root collections from Firestore (read-only) + user's existing collection docs
      const [
        legacyProdSnap,
        legacySalesSnap,
        legacyInstSnap,
        legacyClosingsSnap,
        legacySettingsSnap,
        userProdSnap,
        userSalesSnap,
        userInstSnap,
        userClosingsSnap,
        userSettingsSnap,
      ] = await Promise.all([
        getDocs(collection(db, 'products')),
        getDocs(collection(db, 'sales')),
        getDocs(collection(db, 'installments')),
        getDocs(collection(db, 'closings')),
        getDoc(doc(db, 'settings', 'config')),
        getDocs(collection(db, 'users', targetUid, 'products')),
        getDocs(collection(db, 'users', targetUid, 'sales')),
        getDocs(collection(db, 'users', targetUid, 'installments')),
        getDocs(collection(db, 'users', targetUid, 'closings')),
        getDoc(doc(db, 'users', targetUid, 'settings', 'config')),
      ]);

      const existingUserProductIds = new Set(userProdSnap.docs.map((d) => d.id));
      const existingUserSaleIds = new Set(userSalesSnap.docs.map((d) => d.id));
      const existingUserInstIds = new Set(userInstSnap.docs.map((d) => d.id));
      const existingUserClosingIds = new Set(userClosingsSnap.docs.map((d) => d.id));

      // Combine Firestore root docs with any legacy localStorage fallback (without overwriting)
      const productMap = new Map<string, Product>();
      legacyProdSnap.docs.forEach((d) => {
        productMap.set(d.id, sanitizeProductForFirestore(d.data(), d.id));
      });
      loadLegacyLocalCached<Product[]>('products', []).forEach((p) => {
        if (p?.id && !productMap.has(p.id)) {
          productMap.set(p.id, sanitizeProductForFirestore(p, p.id));
        }
      });

      const saleMap = new Map<string, Sale>();
      legacySalesSnap.docs.forEach((d) => {
        saleMap.set(d.id, sanitizeSaleForFirestore(d.data(), d.id));
      });
      loadLegacyLocalCached<Sale[]>('sales', []).forEach((s) => {
        if (s?.id && !saleMap.has(s.id)) {
          saleMap.set(s.id, sanitizeSaleForFirestore(s, s.id));
        }
      });

      const instMap = new Map<string, Installment>();
      legacyInstSnap.docs.forEach((d) => {
        instMap.set(d.id, sanitizeInstallmentForFirestore(d.data(), d.id));
      });
      loadLegacyLocalCached<Installment[]>('installments', []).forEach((i) => {
        if (i?.id && !instMap.has(i.id)) {
          instMap.set(i.id, sanitizeInstallmentForFirestore(i, i.id));
        }
      });

      const closingMap = new Map<string, Closing>();
      legacyClosingsSnap.docs.forEach((d) => {
        closingMap.set(d.id, sanitizeClosingForFirestore(d.data(), d.id));
      });
      loadLegacyLocalCached<Closing[]>('closings', []).forEach((c) => {
        if (c?.id && !closingMap.has(c.id)) {
          closingMap.set(c.id, sanitizeClosingForFirestore(c, c.id));
        }
      });

      const legacySettingsRaw = legacySettingsSnap.exists()
        ? legacySettingsSnap.data()
        : loadLegacyLocalCached<Settings | null>('settings', null);
      const effectiveMigratedSettings = legacySettingsRaw
        ? sanitizeSettingsForFirestore(legacySettingsRaw)
        : buildDefaultSettings(refreshedUser);

      const batchOps: Array<{ ref: any; data: any; merge?: boolean }> = [];

      productMap.forEach((prod, id) => {
        if (!existingUserProductIds.has(id)) {
          batchOps.push({
            ref: doc(db, 'users', targetUid, 'products', id),
            data: prod,
          });
        }
      });

      const instBySaleId = new Map<string, Installment[]>();
      instMap.forEach((inst) => {
        const list = instBySaleId.get(inst.saleId) || [];
        list.push(inst);
        instBySaleId.set(inst.saleId, list);
      });

      saleMap.forEach((sale, id) => {
        if (!existingUserSaleIds.has(id)) {
          const cleanMigratedSale =
            effectiveMigratedSettings.capitalSyncV2 === true
              ? sale
              : { ...sale, costPrice: 0, profit: 0 };
          batchOps.push({
            ref: doc(db, 'users', targetUid, 'sales', id),
            data: cleanMigratedSale,
          });
        }
        const saleInsts = (instBySaleId.get(id) || []).sort((a, b) => a.number - b.number);
        batchOps.push({
          ref: doc(db, 'publicContracts', id),
          data: buildPublicContractPayload(
            sale,
            targetUid,
            effectiveMigratedSettings,
            saleInsts[0]?.dueDate
          ),
        });
      });

      instMap.forEach((inst, id) => {
        if (!existingUserInstIds.has(id)) {
          batchOps.push({
            ref: doc(db, 'users', targetUid, 'installments', id),
            data: inst,
          });
        }
      });

      closingMap.forEach((closing, id) => {
        if (!existingUserClosingIds.has(id)) {
          batchOps.push({
            ref: doc(db, 'users', targetUid, 'closings', id),
            data: closing,
          });
        }
      });

      if (legacySettingsRaw && !userSettingsSnap.exists()) {
        batchOps.push({
          ref: doc(db, 'users', targetUid, 'settings', 'config'),
          data: effectiveMigratedSettings,
        });
      }

      if (batchOps.length > 0) {
        await commitBatchedWrites(batchOps);
      }

      const counts = {
        products: productMap.size,
        sales: saleMap.size,
        installments: instMap.size,
        closings: closingMap.size,
      };

      await setDoc(migrationRef, {
        completed: true,
        migratedAt: new Date().toISOString(),
        sourceEmail: PRINCIPAL_OWNER_EMAIL,
        counts,
      });

      setMigrationState({ status: 'completed', counts });
    } catch (err: any) {
      console.error('Erro ao vincular dados anteriores à conta principal:', err);
      if (err?.code === 'permission-denied') {
        setMigrationState({ status: 'needs_verification' });
      } else {
        setMigrationState({
          status: 'error',
          errorMessage: err?.message || 'Erro ao migrar dados anteriores.',
        });
      }
    } finally {
      migrationRunningRef.current = false;
    }
  }, []);

  const retryLegacyMigration = useCallback(async () => {
    const activeUser = auth.currentUser || user;
    if (!activeUser) return;
    await runPrincipalOwnerMigration(activeUser);
  }, [user, runPrincipalOwnerMigration]);

  // Reset state immediately when user changes & attach strictly scoped Firestore listeners
  useEffect(() => {
    if (!user || !uid) {
      setClients([]);
      setIdfaceRegistrations([]);
      setIdfaceConfigStatus(null);
      setProducts([]);
      setSales([]);
      setInstallments([]);
      setClosings([]);
      setSettings(buildDefaultSettings(null));
      setMigrationState({ status: 'idle' });
      setIsInitialLoading(false);
      syncedPublicIdsRef.current.clear();
      checkedPublicSigIdsRef.current.clear();
      publicSignaturesRef.current.clear();
      return;
    }

    // Load only THIS user's isolated local cache (never shared across users)
    const cachedClients = loadUserCached<Client[]>(uid, 'clients', []);
    const cachedIdfaceRegs = loadUserCached<IdfaceRegistration[]>(uid, 'idfaceRegistrations', []);
    const cachedProducts = loadUserCached<Product[]>(uid, 'products', []);
    const cachedSales = loadUserCached<Sale[]>(uid, 'sales', []);
    const cachedInstallments = loadUserCached<Installment[]>(uid, 'installments', []);
    const cachedClosings = loadUserCached<Closing[]>(uid, 'closings', []);
    const cachedSettings = loadUserCached<Settings | null>(uid, 'settings', null);

    setClients(cachedClients);
    setIdfaceRegistrations(cachedIdfaceRegs);
    setProducts(cachedProducts);
    setSales(cachedSales);
    setInstallments(cachedInstallments);
    setClosings(cachedClosings);
    setSettings(cachedSettings ? mergeSettingsWithDefaults(cachedSettings, user) : buildDefaultSettings(user));
    setMigrationState({ status: 'idle' });
    syncedPublicIdsRef.current.clear();
    checkedPublicSigIdsRef.current.clear();
    publicSignaturesRef.current.clear();

    const hasUserCache = cachedSales.length > 0 || cachedProducts.length > 0;
    setIsInitialLoading(!hasUserCache);

    // Ensure user profile doc exists
    const ensureUserProfile = async () => {
      try {
        const profileRef = doc(db, 'users', uid);
        const existingSnap = await getDoc(profileRef);
        const nowIso = new Date().toISOString();
        const existingCreatedAt = existingSnap.exists() ? existingSnap.data()?.createdAt : undefined;
        await setDoc(
          profileRef,
          cleanData({
            uid,
            email: String(user.email || '').slice(0, 320),
            displayName: user.displayName ? String(user.displayName).slice(0, 200) : undefined,
            createdAt: existingCreatedAt || nowIso,
            updatedAt: nowIso,
          })
        );
      } catch (err: any) {
        if (err?.code !== 'unavailable') {
          console.warn('Perfil de usuário notice:', err?.code || err);
        }
      }
    };

    ensureUserProfile();

    if (isPrincipalOwnerEmail(user.email)) {
      runPrincipalOwnerMigration(user);
    }

    let loadedProducts = false;
    let loadedSales = false;
    let settingsChecked = false;
    let settingsHasV2 = false;
    let latestSalesDocs: Sale[] = [];
    let latestRawSettings: Partial<Settings> = {};
    let v2ResetTriggered = false;

    const maybeRunCapitalResetV2 = async () => {
      if (v2ResetTriggered || !settingsChecked || !loadedSales || settingsHasV2) return;
      v2ResetTriggered = true;
      try {
        const salesNeedingZero = latestSalesDocs.filter(
          (s) => (Number(s.costPrice) || 0) !== 0 || (Number(s.profit) || 0) !== 0
        );
        if (salesNeedingZero.length > 0) {
          const CHUNK = 350;
          for (let i = 0; i < salesNeedingZero.length; i += CHUNK) {
            const batch = writeBatch(db);
            salesNeedingZero.slice(i, i + CHUNK).forEach((s) => {
              batch.update(doc(db, 'users', uid, 'sales', s.id), {
                costPrice: 0,
                profit: 0,
              });
            });
            await batch.commit();
          }
          const zeroedLocal = latestSalesDocs.map((s) => ({ ...s, costPrice: 0, profit: 0 }));
          setSales(zeroedLocal);
          saveUserCached(uid, 'sales', zeroedLocal);
        }

        const nextSettings = mergeSettingsWithDefaults({ ...latestRawSettings, capitalSyncV2: true }, user);
        await setDoc(doc(db, 'users', uid, 'settings', 'config'), sanitizeSettingsForFirestore(nextSettings));
        setSettings(nextSettings);
        saveUserCached(uid, 'settings', nextSettings);
      } catch (err) {
        console.warn('Capital V2 baseline reset notice:', err);
      }
    };

    const checkFinished = () => {
      if (loadedProducts && loadedSales) {
        setIsInitialLoading(false);
      }
    };

    const safetyTimer = setTimeout(() => {
      setIsInitialLoading(false);
    }, 1800);

    const unsubClients = onSnapshot(
      collection(db, 'users', uid, 'clients'),
      (snapshot) => {
        const data = snapshot.docs.map((d) => ({ ...d.data(), id: d.id } as Client));
        setClients(data);
        saveUserCached(uid, 'clients', data);
      },
      (err) => {
        console.warn('Snapshot notice [user clients]:', err?.code || err);
        if (err?.code !== 'permission-denied' && err?.code !== 'unavailable') {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/clients`);
        }
      }
    );

    const unsubIdfaceRegs = onSnapshot(
      collection(db, 'users', uid, 'idfaceRegistrations'),
      (snapshot) => {
        const data = snapshot.docs.map((d) => ({ ...d.data(), id: d.id } as IdfaceRegistration));
        data.sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
        setIdfaceRegistrations(data);
        saveUserCached(uid, 'idfaceRegistrations', data);
      },
      (err) => {
        console.warn('Snapshot notice [user idfaceRegistrations]:', err?.code || err);
        if (err?.code !== 'permission-denied' && err?.code !== 'unavailable') {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/idfaceRegistrations`);
        }
      }
    );

    const unsubProducts = onSnapshot(
      collection(db, 'users', uid, 'products'),
      (snapshot) => {
        const data = snapshot.docs.map((d) => ({ ...d.data(), id: d.id } as Product));
        setProducts(data);
        saveUserCached(uid, 'products', data);
        loadedProducts = true;
        checkFinished();
      },
      (err) => {
        console.warn('Snapshot notice [user products]:', err?.code || err);
        if (err?.code !== 'permission-denied' && err?.code !== 'unavailable') {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/products`);
        }
        loadedProducts = true;
        checkFinished();
      }
    );

    const mergeKnownPublicSignatures = (salesList: Sale[]): Sale[] => {
      if (publicSignaturesRef.current.size === 0) return salesList;
      return salesList.map((s) => {
        const cleanSid = String(s.id || '').trim();
        const sig = publicSignaturesRef.current.get(cleanSid) || publicSignaturesRef.current.get(s.id);
        if (!sig) return s;
        if (hasCompleteSignature(s)) return s;
        return {
          ...s,
          ...sig,
          signature: sig.signature || s.signature,
          signatureImage: sig.signatureImage || s.signatureImage,
        };
      });
    };

    const syncPublicDocIntoSystem = async (saleId: string, pubData: any) => {
      const cleanSaleId = String(saleId || '').trim();
      if (!cleanSaleId) return;
      const sigPayload = extractSignaturePayloadFromPublic(pubData);
      if (!sigPayload) return;

      publicSignaturesRef.current.set(cleanSaleId, sigPayload);

      setSales((prev) => {
        let changed = false;
        const next = prev.map((s) => {
          const sid = String(s.id || '').trim();
          if (sid !== cleanSaleId && s.id !== cleanSaleId) return s;
          if (
            hasCompleteSignature(s) &&
            (!sigPayload.signatureHash || s.signatureHash === sigPayload.signatureHash)
          ) {
            return s;
          }
          changed = true;
          return {
            ...s,
            ...sigPayload,
            signature: sigPayload.signature || s.signature,
            signatureImage: sigPayload.signatureImage || s.signatureImage,
          };
        });
        if (changed) {
          saveUserCached(uid, 'sales', next);
          return next;
        }
        return prev;
      });

      try {
        const saleRef = doc(db, 'users', uid, 'sales', cleanSaleId);
        const saleSnap = await getDoc(saleRef);
        if (!saleSnap.exists()) return;
        const existingData = saleSnap.data() as Partial<Sale>;
        const needsPersist =
          !existingData?.isSigned ||
          (Boolean(sigPayload.signatureImage) && !existingData?.signatureImage) ||
          (Boolean(sigPayload.signature) && !existingData?.signature?.signed) ||
          (Boolean(sigPayload.signatureHash) && existingData?.signatureHash !== sigPayload.signatureHash);

        if (needsPersist) {
          try {
            await updateDoc(saleRef, sigPayload);
          } catch {
            // Fallback: heal legacy sale doc fields so isValidSale passes cleanly while preserving createdAt
            const healedSale = sanitizeSaleForFirestore(
              {
                ...existingData,
                ...sigPayload,
                createdAt:
                  typeof existingData?.createdAt === 'string' && existingData.createdAt
                    ? existingData.createdAt
                    : new Date().toISOString(),
              },
              cleanSaleId
            );
            await setDoc(saleRef, healedSale);
          }
        }
      } catch (syncErr) {
        console.warn('Sincronização de assinatura pública:', syncErr);
      }
    };

    const unsubSales = onSnapshot(
      collection(db, 'users', uid, 'sales'),
      (snapshot) => {
        const rawDocs = snapshot.docs.map((d) => ({ ...d.data(), id: d.id } as Sale));
        const data = mergeKnownPublicSignatures(rawDocs);
        latestSalesDocs = data;
        setSales(data);
        saveUserCached(uid, 'sales', data);
        loadedSales = true;
        checkFinished();
        maybeRunCapitalResetV2();
      },
      (err) => {
        console.warn('Snapshot notice [user sales]:', err?.code || err);
        if (err?.code !== 'permission-denied' && err?.code !== 'unavailable') {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/sales`);
        }
        loadedSales = true;
        checkFinished();
      }
    );

    const unsubInstallments = onSnapshot(
      collection(db, 'users', uid, 'installments'),
      (snapshot) => {
        const data = snapshot.docs.map((d) => ({ ...d.data(), id: d.id } as Installment));
        setInstallments(data);
        saveUserCached(uid, 'installments', data);
      },
      (err) => {
        console.warn('Snapshot notice [user installments]:', err?.code || err);
        if (err?.code !== 'permission-denied' && err?.code !== 'unavailable') {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/installments`);
        }
      }
    );

    const unsubClosings = onSnapshot(
      collection(db, 'users', uid, 'closings'),
      (snapshot) => {
        const data = snapshot.docs.map((d) => ({ ...d.data(), id: d.id } as Closing));
        setClosings(data);
        saveUserCached(uid, 'closings', data);
      },
      (err) => {
        console.warn('Snapshot notice [user closings]:', err?.code || err);
        if (err?.code !== 'permission-denied' && err?.code !== 'unavailable') {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/closings`);
        }
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'users', uid, 'settings', 'config'),
      (docSnapshot) => {
        if (docSnapshot.exists()) {
          const rawSettings = docSnapshot.data() as Settings;
          latestRawSettings = rawSettings;
          settingsHasV2 = rawSettings?.capitalSyncV2 === true;
          const merged = mergeSettingsWithDefaults(rawSettings, user);
          setSettings(merged);
          saveUserCached(uid, 'settings', merged);
        } else {
          latestRawSettings = {};
          settingsHasV2 = false;
        }
        settingsChecked = true;
        maybeRunCapitalResetV2();
      },
      (err) => {
        console.warn('Snapshot notice [user settings]:', err?.code || err);
        if (err?.code !== 'permission-denied' && err?.code !== 'unavailable') {
          handleFirestoreError(err, OperationType.GET, `users/${uid}/settings/config`);
        }
      }
    );

    // Real-time sync of customer signatures submitted via public link (?sign=<saleId>)
    const unsubPublicSignatures = onSnapshot(
      query(collection(db, 'publicContracts'), where('ownerUid', '==', uid)),
      async (snapshot) => {
        for (const change of snapshot.docs) {
          const pub = change.data();
          const sigPayload = extractSignaturePayloadFromPublic(pub);
          if (!sigPayload) continue;
          const saleId = String(pub?.saleId || change.id).trim();
          await syncPublicDocIntoSystem(saleId, pub);
        }
      },
      (err) => {
        console.warn('Snapshot notice [publicContracts]:', err?.code || err);
      }
    );

    return () => {
      clearTimeout(safetyTimer);
      unsubClients();
      unsubIdfaceRegs();
      unsubProducts();
      unsubSales();
      unsubInstallments();
      unsubClosings();
      unsubSettings();
      unsubPublicSignatures();
    };
  }, [user, uid, mergeSettingsWithDefaults, runPrincipalOwnerMigration]);

  const applySignatureToStateAndUserSale = useCallback(
    async (saleId: string, pubData: any): Promise<Partial<Sale> | null> => {
      if (!uid) return null;
      const cleanSaleId = String(saleId || '').trim();
      if (!cleanSaleId) return null;
      const sigPayload = extractSignaturePayloadFromPublic(pubData);
      if (!sigPayload) return null;

      publicSignaturesRef.current.set(cleanSaleId, sigPayload);

      setSales((prev) => {
        let changed = false;
        const next = prev.map((s) => {
          const sid = String(s.id || '').trim();
          if (sid !== cleanSaleId && s.id !== cleanSaleId) return s;
          if (
            hasCompleteSignature(s) &&
            (!sigPayload.signatureHash || s.signatureHash === sigPayload.signatureHash)
          ) {
            return s;
          }
          changed = true;
          return {
            ...s,
            ...sigPayload,
            signature: sigPayload.signature || s.signature,
            signatureImage: sigPayload.signatureImage || s.signatureImage,
          };
        });
        if (changed) {
          saveUserCached(uid, 'sales', next);
          return next;
        }
        return prev;
      });

      try {
        const saleRef = doc(db, 'users', uid, 'sales', cleanSaleId);
        const saleSnap = await getDoc(saleRef);
        if (saleSnap.exists()) {
          const existingData = saleSnap.data() as Partial<Sale>;
          const needsPersist =
            !existingData?.isSigned ||
            (Boolean(sigPayload.signatureImage) && !existingData?.signatureImage) ||
            (Boolean(sigPayload.signature) && !existingData?.signature?.signed) ||
            (Boolean(sigPayload.signatureHash) && existingData?.signatureHash !== sigPayload.signatureHash);

          if (needsPersist) {
            try {
              await updateDoc(saleRef, sigPayload);
            } catch {
              const healedSale = sanitizeSaleForFirestore(
                {
                  ...existingData,
                  ...sigPayload,
                  createdAt:
                    typeof existingData?.createdAt === 'string' && existingData.createdAt
                      ? existingData.createdAt
                      : new Date().toISOString(),
                },
                cleanSaleId
              );
              await setDoc(saleRef, healedSale);
            }
          }
        }
      } catch (err) {
        console.warn('Persistência de assinatura no cadastro da venda:', err);
      }

      return sigPayload;
    },
    [uid]
  );

  // On-demand direct lookup on publicContracts/{saleId} (bypasses query/cache delays)
  const syncSaleSignatureFromPublic = useCallback(
    async (saleId: string): Promise<Sale | null> => {
      const cleanId = String(saleId || '').trim();
      if (!uid || !cleanId) return null;

      try {
        const pubRef = doc(db, 'publicContracts', cleanId);
        const pubSnap = await getDocFromServer(pubRef).catch(() => getDoc(pubRef));
        if (!pubSnap.exists()) return null;

        const sigPayload = await applySignatureToStateAndUserSale(cleanId, pubSnap.data());
        if (!sigPayload) return null;

        const existingSale = sales.find(
          (s) => s.id === cleanId || String(s.id || '').trim() === cleanId
        );
        if (!existingSale) return null;

        return {
          ...existingSale,
          ...sigPayload,
          signature: sigPayload.signature || existingSale.signature,
          signatureImage: sigPayload.signatureImage || existingSale.signatureImage,
        };
      } catch (err) {
        console.warn('Busca sob demanda de assinatura pública:', err);
        return null;
      }
    },
    [uid, sales, applySignatureToStateAndUserSale]
  );

  // Ensure every sale owned by the current user has an up-to-date publicContracts mirror for ?sign= links
  const syncPublicContract = useCallback(
    async (sale: Sale, currentSettings?: Settings, saleInstallments?: Installment[]) => {
      if (!uid || !sale?.id) return;
      if (sale.saleType && sale.saleType !== 'crediario') return;
      const cleanId = String(sale.id).trim();
      try {
        const pubRef = doc(db, 'publicContracts', cleanId);
        let saleForPayload = sale;

        if (!hasCompleteSignature(saleForPayload)) {
          const cachedSig = publicSignaturesRef.current.get(cleanId);
          if (cachedSig) {
            saleForPayload = { ...saleForPayload, ...cachedSig };
          } else {
            const existingPub = await getDocFromServer(pubRef).catch(() => getDoc(pubRef));
            if (existingPub.exists()) {
              const sigPayload = await applySignatureToStateAndUserSale(cleanId, existingPub.data());
              if (sigPayload) {
                saleForPayload = { ...saleForPayload, ...sigPayload };
              }
            }
          }
        }

        const effSettings = currentSettings || settings;
        const firstInst = (saleInstallments || installments)
          .filter((i) => i.saleId === cleanId || i.saleId === sale.id)
          .sort((a, b) => a.number - b.number)[0];
        const payload = buildPublicContractPayload(saleForPayload, uid, effSettings, firstInst?.dueDate);
        await setDoc(pubRef, payload);
        syncedPublicIdsRef.current.add(cleanId);
      } catch (err) {
        console.warn('Sync publicContract notice:', err);
      }
    },
    [uid, settings, installments, applySignatureToStateAndUserSale]
  );

  // Lazily backfill missing publicContracts AND pull any already-signed publicContracts into the system
  useEffect(() => {
    if (!uid || sales.length === 0) return;
    const candidates = sales.filter((s) => {
      const cleanId = String(s.id || '').trim();
      if (!cleanId || (s.saleType && s.saleType !== 'crediario')) return false;
      const needsBackfill = !syncedPublicIdsRef.current.has(cleanId);
      const needsSigCheck = !hasCompleteSignature(s) && !checkedPublicSigIdsRef.current.has(cleanId);
      return needsBackfill || needsSigCheck;
    });
    if (candidates.length === 0) return;

    candidates.forEach((sale) => {
      const cleanId = String(sale.id).trim();
      syncedPublicIdsRef.current.add(cleanId);
      checkedPublicSigIdsRef.current.add(cleanId);
    });

    (async () => {
      for (const sale of candidates) {
        const cleanId = String(sale.id).trim();
        try {
          const pubRef = doc(db, 'publicContracts', cleanId);
          const pubSnap = await getDocFromServer(pubRef).catch(() => getDoc(pubRef));
          if (!pubSnap.exists()) {
            const firstInst = installments
              .filter((i) => i.saleId === cleanId || i.saleId === sale.id)
              .sort((a, b) => a.number - b.number)[0];
            const fallbackImei = products.find((p) => p.id === sale.productId)?.imei;
            const enrichedSale =
              sale.productImei || !fallbackImei ? sale : { ...sale, productImei: fallbackImei };
            await setDoc(pubRef, buildPublicContractPayload(enrichedSale, uid, settings, firstInst?.dueDate));
          } else {
            await applySignatureToStateAndUserSale(cleanId, pubSnap.data());
          }
        } catch {}
      }
    })();
  }, [uid, sales, installments, products, settings, applySignatureToStateAndUserSale]);

  const saveSettings = async (newSettings: Settings) => {
    if (!uid) return;
    try {
      const updated = { ...newSettings };
      const currentOperator = updated.currentOperator || 'operator1';

      if (currentOperator === 'operator1') {
        updated.op1Name = updated.userName;
        updated.op1Role = updated.userRole;
        updated.op1Function = updated.userFunction;
        updated.op1Email = updated.userEmail;
        updated.op1Photo = updated.profilePhoto;
        updated.op1PixName = updated.pixName;
        updated.op1PixKey = updated.pixKey;
        updated.op1PixType = updated.pixType;
      } else {
        updated.op2Name = updated.userName;
        updated.op2Role = updated.userRole;
        updated.op2Function = updated.userFunction;
        updated.op2Email = updated.userEmail;
        updated.op2Photo = updated.profilePhoto;
        updated.op2PixName = updated.pixName;
        updated.op2PixKey = updated.pixKey;
        updated.op2PixType = updated.pixType;
      }

      const sanitized = sanitizeSettingsForFirestore(updated);
      await setDoc(doc(db, 'users', uid, 'settings', 'config'), sanitized);
      setSettings(updated);
      saveUserCached(uid, 'settings', updated);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/settings/config`);
    }
  };

  const addProduct = async (p: Omit<Product, 'id' | 'createdAt'>) => {
    if (!uid) return;
    const id = crypto.randomUUID();
    const newProduct = sanitizeProductForFirestore(
      {
        ...p,
        quantity: p.quantity !== undefined ? p.quantity : 1,
        createdAt: new Date().toISOString(),
      },
      id
    );
    try {
      await setDoc(doc(db, 'users', uid, 'products', id), newProduct);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/products/${id}`);
    }
  };

  const addProductsBatch = async (items: Array<Omit<Product, 'id' | 'createdAt'>>): Promise<Product[]> => {
    if (!uid || items.length === 0) return [];
    const nowIso = new Date().toISOString();
    const createdProducts: Product[] = items.map((item) => {
      const id = crypto.randomUUID();
      return sanitizeProductForFirestore(
        {
          ...item,
          quantity: item.quantity !== undefined ? item.quantity : 1,
          status: item.status || 'Disponivel',
          createdAt: nowIso,
        },
        id
      );
    });

    // Update local state & cache immediately so new devices appear without delay
    const nextList = [...createdProducts, ...products];
    setProducts(nextList);
    saveUserCached(uid, 'products', nextList);

    try {
      const chunkSize = 400;
      for (let i = 0; i < createdProducts.length; i += chunkSize) {
        const chunk = createdProducts.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        chunk.forEach((prod) => {
          batch.set(doc(db, 'users', uid, 'products', prod.id), prod);
        });
        await batch.commit();
      }
      return createdProducts;
    } catch (err: any) {
      if (err?.code !== 'unavailable') {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/products`);
        return [];
      }
      return createdProducts;
    }
  };

  const deleteProduct = async (id: string) => {
    if (!uid) return;
    try {
      await deleteDoc(doc(db, 'users', uid, 'products', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/products/${id}`);
    }
  };

  const updateProduct = async (id: string, updates: Partial<Product>) => {
    if (!uid) return;
    try {
      const sanitizedUpdates: Partial<Product> = { ...updates };
      if ('imei' in sanitizedUpdates) {
        sanitizedUpdates.imei =
          typeof sanitizedUpdates.imei === 'string' ? sanitizedUpdates.imei.trim().slice(0, 64) : '';
      }
      if ('color' in sanitizedUpdates) {
        sanitizedUpdates.color =
          typeof sanitizedUpdates.color === 'string' ? sanitizedUpdates.color.trim().slice(0, 80) : '';
      }
      await updateDoc(doc(db, 'users', uid, 'products', id), cleanData(sanitizedUpdates));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/products/${id}`);
    }
  };

  const addClient = async (
    c: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<Client | null> => {
    if (!uid) return null;
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const newClient = sanitizeClientForFirestore(
      {
        ...c,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      id
    );
    const nextList = [newClient, ...clients.filter((item) => item.id !== id)];
    setClients(nextList);
    saveUserCached(uid, 'clients', nextList);
    try {
      await setDoc(doc(db, 'users', uid, 'clients', id), newClient);
      return newClient;
    } catch (err: any) {
      if (err?.code !== 'unavailable') {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/clients/${id}`);
      }
      return newClient;
    }
  };

  const updateClient = async (id: string, updates: Partial<Client>): Promise<boolean> => {
    if (!uid) return false;
    const cleanId = (id || '').trim();
    const existingClient = clients.find((c) => c.id === cleanId || c.id === id);
    if (!existingClient) return false;

    const nowIso = new Date().toISOString();
    const updatedClient = sanitizeClientForFirestore(
      {
        ...existingClient,
        ...updates,
        createdAt: existingClient.createdAt,
        updatedAt: nowIso,
      },
      cleanId
    );

    const nextList = clients.map((c) => (c.id === cleanId || c.id === id ? updatedClient : c));
    setClients(nextList);
    saveUserCached(uid, 'clients', nextList);

    try {
      await setDoc(doc(db, 'users', uid, 'clients', cleanId), updatedClient);
      return true;
    } catch (err: any) {
      if (err?.code !== 'unavailable') {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/clients/${cleanId}`);
        return false;
      }
      return true;
    }
  };

  const deleteClientProfile = async (id: string): Promise<boolean> => {
    if (!uid) return false;
    const cleanId = (id || '').trim();
    const nextList = clients.filter((c) => c.id !== cleanId && c.id !== id);
    setClients(nextList);
    saveUserCached(uid, 'clients', nextList);
    try {
      await deleteDoc(doc(db, 'users', uid, 'clients', cleanId));
      return true;
    } catch (err: any) {
      if (err?.code !== 'unavailable') {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/clients/${cleanId}`);
        return false;
      }
      return true;
    }
  };

  const registerSale = async (data: {
    productId: string;
    productName?: string;
    productColor?: string;
    saleType?: SaleType;
    clientId?: string;
    client: string;
    clientPhone: string;
    clientCpf: string;
    clientRg?: string;
    clientAddress?: string;
    installments: number;
    saleDate?: string;
    firstDueDate: string;
    percentageAdjustment: number;
    manualSalePrice: number;
    downPayment: number;
    isInterestOnly?: boolean;
    interestRate?: number;
    costPrice?: number;
    sellerName?: string;
    productImei?: string;
    paymentConfirmed?: boolean;
    warrantyText?: string;
    deviceBasePrice?: number;
    cardInstallments?: number;
    cardInstallmentValue?: number;
    cardTotalCharged?: number;
    cardDownPaymentMethod?: CardDownPaymentMethod;
    cardFinancedAmount?: number;
  }): Promise<Sale | null> => {
    if (!uid) return null;
    try {
      const cleanProdId = (data.productId || '').trim();
      const matchedProduct = products.find(
        (p) => p.id === cleanProdId || p.id === data.productId || String(p.id).trim() === cleanProdId
      );
      const productExistsInStock = Boolean(matchedProduct);

      const product: Product = matchedProduct || {
        id: cleanProdId || crypto.randomUUID(),
        name: 'Ativo Comercial',
        cost: data.costPrice || 0,
        sale: data.manualSalePrice || 0,
        category: 'Geral',
        status: 'Vendido',
        createdAt: new Date().toISOString(),
        quantity: 0,
      };

      const resolvedSaleType: SaleType =
        data.saleType === 'pix' || data.saleType === 'credit_card' ? data.saleType : 'crediario';

      let finalTotal = 0;
      let downPayment = 0;
      let installmentsCount = 1;
      let installmentValue = 0;
      let status: 'Ativa' | 'Liquidada' = 'Ativa';
      let isInterestOnly = false;
      let interestRate = 0;
      let deviceBasePrice: number | undefined = undefined;
      let cardInstallments: number | undefined = undefined;
      let cardInstallmentValue: number | undefined = undefined;
      let cardTotalCharged: number | undefined = undefined;
      let cardDownPaymentMethod: CardDownPaymentMethod | undefined = undefined;
      let cardFinancedAmount: number | undefined = undefined;

      if (resolvedSaleType === 'pix') {
        const paid = Math.max(0, Number(data.manualSalePrice) || product.sale || 0);
        finalTotal = Number(paid.toFixed(2));
        downPayment = finalTotal;
        installmentsCount = 1;
        installmentValue = finalTotal;
        status = 'Liquidada';
      } else if (resolvedSaleType === 'credit_card') {
        cardInstallments = Math.min(18, Math.max(1, Math.round(Number(data.cardInstallments) || 1)));
        deviceBasePrice = Number(
          Math.max(0, Number(data.deviceBasePrice ?? data.manualSalePrice) || product.sale || 0).toFixed(2)
        );
        downPayment = Number(Math.max(0, Number(data.downPayment) || 0).toFixed(2));
        const defaultFinanced = Math.max(0, Number((deviceBasePrice - downPayment).toFixed(2)));
        const rawTotal = Number(data.cardTotalCharged ?? data.manualSalePrice);
        cardTotalCharged = Number(
          (Number.isFinite(rawTotal) && rawTotal >= 0 ? rawTotal : downPayment + defaultFinanced).toFixed(2)
        );
        cardFinancedAmount =
          data.cardFinancedAmount !== undefined && Number.isFinite(Number(data.cardFinancedAmount))
            ? Number(Math.max(0, Number(data.cardFinancedAmount)).toFixed(2))
            : Number(Math.max(0, cardTotalCharged - downPayment).toFixed(2));
        cardInstallmentValue =
          data.cardInstallmentValue !== undefined && Number.isFinite(Number(data.cardInstallmentValue)) && Number(data.cardInstallmentValue) >= 0
            ? Number(Number(data.cardInstallmentValue).toFixed(2))
            : Number((cardFinancedAmount / cardInstallments).toFixed(2));
        if (downPayment > 0) {
          cardDownPaymentMethod =
            data.cardDownPaymentMethod === 'Dinheiro' || data.cardDownPaymentMethod === 'Outro'
              ? data.cardDownPaymentMethod
              : 'Pix';
        }
        finalTotal = cardTotalCharged;
        installmentsCount = cardInstallments;
        installmentValue = cardInstallmentValue;
        status = 'Liquidada';
      } else {
        const salePrice = data.manualSalePrice || product.sale || 0;
        const adjustAmount = (salePrice * (data.percentageAdjustment || 0)) / 100;
        finalTotal = salePrice + adjustAmount;
        downPayment = data.downPayment || 0;
        installmentsCount = Math.max(1, Number(data.installments) || 1);
        isInterestOnly = Boolean(data.isInterestOnly);
        interestRate = Number(data.interestRate) || 0;

        if (isInterestOnly) {
          installmentValue = finalTotal * (interestRate / 100);
        } else {
          const remainingToFinance = Math.max(0, finalTotal - downPayment);
          installmentValue = installmentsCount > 0 ? remainingToFinance / installmentsCount : 0;
        }
      }

      const costForProfit =
        data.costPrice !== undefined && Number.isFinite(Number(data.costPrice))
          ? Math.max(0, Number(data.costPrice))
          : 0;
      const profit = costForProfit > 0 ? Number((finalTotal - costForProfit).toFixed(2)) : 0;

      const defaultSeller =
        settings.userName && settings.userName.toLowerCase() !== 'nexus commerce'
          ? settings.userName
          : (settings.currentOperator === 'operator2' ? settings.op2Name : settings.op1Name) ||
            settings.userName ||
            'Operador';

      const actualSaleDate = data.saleDate || getLocalDateString();
      const saleId = crypto.randomUUID();
      const resolvedProductImei = (data.productImei || product.imei || '').trim().slice(0, 64);
      const resolvedProductColor = (data.productColor || product.color || '').trim().slice(0, 80);
      const resolvedProductName = (data.productName || '').trim().slice(0, 200) || product.name;
      const newSale = sanitizeSaleForFirestore(
        {
          id: saleId,
          productId: product.id,
          productName: resolvedProductName,
          productColor: resolvedProductColor || undefined,
          productImei: resolvedProductImei || undefined,
          saleType: resolvedSaleType,
          clientId: data.clientId ? String(data.clientId).trim().slice(0, 128) : undefined,
          client: (data.client || '').trim(),
          clientPhone: (data.clientPhone || '').trim(),
          clientCpf: (data.clientCpf || '').trim(),
          clientRg: (data.clientRg || '').trim() || undefined,
          clientAddress: (data.clientAddress || '').trim(),
          total: finalTotal,
          downPayment,
          profit,
          installmentsCount,
          installmentValue,
          date: actualSaleDate,
          status,
          createdAt: new Date().toISOString(),
          isInterestOnly,
          interestRate,
          costPrice: costForProfit,
          sellerName: data.sellerName || defaultSeller,
          paymentConfirmed: resolvedSaleType === 'pix' ? Boolean(data.paymentConfirmed) : undefined,
          warrantyText: data.warrantyText ? String(data.warrantyText).trim().slice(0, 200) : undefined,
          deviceBasePrice,
          cardInstallments,
          cardInstallmentValue,
          cardTotalCharged,
          cardDownPaymentMethod,
          cardFinancedAmount,
        },
        saleId
      );

      const currentQty = product.quantity !== undefined ? product.quantity : 1;
      const updatedProductQty = currentQty > 1 ? currentQty - 1 : 0;
      const updatedProductStatus = currentQty > 1 ? 'Disponivel' : 'Vendido';

      const newInstallmentsList: Installment[] = [];
      if (resolvedSaleType === 'crediario') {
        const parsedDate = parseDateSafe(data.firstDueDate) || {
          year: new Date().getFullYear(),
          month: new Date().getMonth() + 1,
          day: new Date().getDate(),
        };
        const y = parsedDate.year;
        const m = parsedDate.month;
        const d = parsedDate.day;

        for (let i = 1; i <= installmentsCount; i++) {
          const dueDate = new Date(y, m - 1 + (i - 1), d, 12, 0, 0);
          if (dueDate.getDate() !== d) dueDate.setDate(0);

          const instId = crypto.randomUUID();
          newInstallmentsList.push(
            sanitizeInstallmentForFirestore(
              {
                id: instId,
                saleId: saleId,
                client: (data.client || '').trim(),
                productName: resolvedProductName,
                number: i,
                total: installmentsCount,
                value: installmentValue,
                dueDate: dueDate.toISOString(),
                status: 'Pendente',
              },
              instId
            )
          );
        }
      }

      const publicContractPayload =
        resolvedSaleType === 'crediario'
          ? buildPublicContractPayload(newSale, uid, settings, newInstallmentsList[0]?.dueDate)
          : null;

      // Update local state immediately
      setSales((prev) => [newSale, ...prev.filter((s) => s.id !== saleId)]);
      if (newInstallmentsList.length > 0) {
        setInstallments((prev) => [...prev.filter((i) => i.saleId !== saleId), ...newInstallmentsList]);
      }
      if (productExistsInStock) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === product.id ? { ...p, quantity: updatedProductQty, status: updatedProductStatus } : p
          )
        );
      }

      saveUserCached(uid, 'sales', [newSale, ...sales.filter((s) => s.id !== saleId)]);
      if (newInstallmentsList.length > 0) {
        saveUserCached(uid, 'installments', [
          ...installments.filter((i) => i.saleId !== saleId),
          ...newInstallmentsList,
        ]);
      }
      if (productExistsInStock) {
        saveUserCached(
          uid,
          'products',
          products.map((p) =>
            p.id === product.id ? { ...p, quantity: updatedProductQty, status: updatedProductStatus } : p
          )
        );
      }

      if (publicContractPayload) {
        syncedPublicIdsRef.current.add(saleId);
      }

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', uid, 'sales', saleId), newSale);
        if (publicContractPayload) {
          batch.set(doc(db, 'publicContracts', saleId), publicContractPayload);
        }

        if (productExistsInStock && product.id) {
          batch.update(doc(db, 'users', uid, 'products', product.id), {
            quantity: updatedProductQty,
            status: updatedProductStatus,
          });
        }

        for (const inst of newInstallmentsList) {
          batch.set(doc(db, 'users', uid, 'installments', inst.id), inst);
        }

        await batch.commit();
        return newSale;
      } catch (err: any) {
        console.warn('Erro ao gravar lote de venda no Firestore, tentando persistência direta:', err);
        try {
          await setDoc(doc(db, 'users', uid, 'sales', saleId), newSale);
          if (publicContractPayload) {
            await setDoc(doc(db, 'publicContracts', saleId), publicContractPayload);
          }
          if (productExistsInStock && product.id) {
            await updateDoc(doc(db, 'users', uid, 'products', product.id), {
              quantity: updatedProductQty,
              status: updatedProductStatus,
            });
          }
          for (const inst of newInstallmentsList) {
            await setDoc(doc(db, 'users', uid, 'installments', inst.id), inst);
          }
          return newSale;
        } catch (innerErr: any) {
          console.error('Falha no fallback de gravação da venda:', innerErr);
          if (innerErr?.code !== 'unavailable') {
            handleFirestoreError(innerErr, OperationType.WRITE, `users/${uid}/sales/${saleId}`);
          }
          return newSale;
        }
      }
    } catch (fatalErr) {
      console.error('Erro inesperado em registerSale:', fatalErr);
      return null;
    }
  };

  const deleteSale = async (id: string): Promise<boolean> => {
    if (!uid) return false;
    try {
      const cleanId = (id || '').trim();
      const sale = sales.find((s) => s.id === cleanId || s.id === id);

      setSales((prev) => prev.filter((s) => s.id !== cleanId && s.id !== id));
      setInstallments((prev) => prev.filter((i) => i.saleId !== cleanId && i.saleId !== id));
      if (sale && sale.productId) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === sale.productId
              ? { ...p, quantity: (p.quantity !== undefined ? p.quantity : 0) + 1, status: 'Disponivel' }
              : p
          )
        );
      }

      const batch = writeBatch(db);

      if (sale && sale.productId) {
        const p = products.find((prod) => prod.id === sale.productId);
        if (p) {
          const currentQty = p.quantity !== undefined ? p.quantity : 0;
          batch.update(doc(db, 'users', uid, 'products', sale.productId), {
            quantity: currentQty + 1,
            status: 'Disponivel',
          });
        }
      }

      batch.delete(doc(db, 'users', uid, 'sales', cleanId));
      batch.delete(doc(db, 'publicContracts', cleanId));
      if (cleanId !== id) {
        batch.delete(doc(db, 'users', uid, 'sales', id));
        batch.delete(doc(db, 'publicContracts', id));
      }

      const saleInstallments = installments.filter((i) => i.saleId === cleanId || i.saleId === id);
      saleInstallments.forEach((i) => {
        batch.delete(doc(db, 'users', uid, 'installments', i.id));
      });

      await batch.commit();
      return true;
    } catch (err) {
      console.error('Erro no lote do Firestore ao excluir contrato, acionando fallback:', err);
      try {
        const cleanId = (id || '').trim();
        await deleteDoc(doc(db, 'users', uid, 'sales', cleanId));
        await deleteDoc(doc(db, 'publicContracts', cleanId)).catch(() => {});
        const saleInstallments = installments.filter((i) => i.saleId === cleanId || i.saleId === id);
        for (const inst of saleInstallments) {
          await deleteDoc(doc(db, 'users', uid, 'installments', inst.id)).catch(() => {});
        }
        return true;
      } catch (fallbackErr) {
        console.error('Erro no fallback de exclusão de contrato:', fallbackErr);
        handleFirestoreError(fallbackErr, OperationType.DELETE, `users/${uid}/sales/${id}`);
        return false;
      }
    }
  };

  const deleteClient = async (clientName: string): Promise<boolean> => {
    if (!uid) return false;
    try {
      const clientSales = sales.filter((s) => s.client === clientName);

      setSales((prev) => prev.filter((s) => s.client !== clientName));
      setInstallments((prev) => prev.filter((i) => i.client !== clientName));

      const batch = writeBatch(db);

      clientSales.forEach((s) => {
        if (s.productId) {
          const p = products.find((prod) => prod.id === s.productId);
          if (p) {
            const currentQty = p.quantity !== undefined ? p.quantity : 0;
            batch.update(doc(db, 'users', uid, 'products', s.productId), {
              quantity: currentQty + 1,
              status: 'Disponivel',
            });
          }
        }
        batch.delete(doc(db, 'users', uid, 'sales', s.id));
        batch.delete(doc(db, 'publicContracts', s.id));
      });

      const clientInstallments = installments.filter((i) => i.client === clientName);
      clientInstallments.forEach((i) => {
        batch.delete(doc(db, 'users', uid, 'installments', i.id));
      });

      await batch.commit();
      return true;
    } catch (err) {
      console.error('Erro ao excluir cliente:', err);
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/deleteClient`);
      return false;
    }
  };

  const payInstallment = async (id: string, paymentMethod: string) => {
    if (!uid) return;
    try {
      const inst = installments.find((i) => i.id === id);
      if (!inst) return;
      const correspondingSale = sales.find((s) => s.id === inst.saleId);

      const batch = writeBatch(db);

      batch.update(
        doc(db, 'users', uid, 'installments', id),
        cleanData({
          status: 'Pago',
          paidAt: new Date().toISOString(),
          paymentMethod,
        })
      );

      if (correspondingSale?.isInterestOnly) {
        const baseDate = inst.dueDate ? new Date(inst.dueDate) : new Date();
        const nextDueDate = new Date(
          baseDate.getFullYear(),
          baseDate.getMonth() + 1,
          baseDate.getDate(),
          12
        );

        if (nextDueDate.getDate() !== baseDate.getDate()) {
          nextDueDate.setDate(0);
        }

        const instId = crypto.randomUUID();
        const nextNumber = inst.number + 1;
        const newTotal = Math.max(correspondingSale.installmentsCount, nextNumber);

        batch.update(doc(db, 'users', uid, 'sales', correspondingSale.id), {
          installmentsCount: newTotal,
        });

        batch.set(
          doc(db, 'users', uid, 'installments', instId),
          sanitizeInstallmentForFirestore(
            {
              id: instId,
              saleId: correspondingSale.id,
              client: inst.client,
              productName: inst.productName,
              number: nextNumber,
              total: newTotal,
              value:
                correspondingSale.installmentValue !== undefined
                  ? correspondingSale.installmentValue
                  : inst.value,
              dueDate: nextDueDate.toISOString(),
              status: 'Pendente',
            },
            instId
          )
        );
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/installments/${id}`);
    }
  };

  const amortizeSale = async (saleId: string, amount: number, paymentMethod: string) => {
    if (!uid) return;
    try {
      const cleanSaleId = (saleId || '').trim();
      const sale = sales.find((s) => s.id === cleanSaleId || s.id === saleId);
      if (!sale) return;

      const numAmount = Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
      const newTotal = Number(Math.max(0, sale.total - numAmount).toFixed(2));
      const isLiquidated = newTotal <= 0.009;

      let newInstallmentValue = 0;
      if (isLiquidated) {
        newInstallmentValue = 0;
      } else if (sale.isInterestOnly) {
        newInstallmentValue = Number((newTotal * ((Number(sale.interestRate) || 0) / 100)).toFixed(2));
      } else {
        const pendingCount = installments.filter(
          (i) => (i.saleId === cleanSaleId || i.saleId === saleId) && i.status === 'Pendente'
        ).length;
        newInstallmentValue = pendingCount > 0 ? Number((newTotal / pendingCount).toFixed(2)) : 0;
      }
      const newStatus = isLiquidated ? 'Liquidada' : 'Ativa';

      const knownPubSig = !hasCompleteSignature(sale) ? publicSignaturesRef.current.get(cleanSaleId) : undefined;
      const updatedSaleObj: Sale = {
        ...sale,
        ...(knownPubSig || {}),
        total: newTotal,
        installmentValue: newInstallmentValue,
        status: newStatus,
      };

      setSales((prev) =>
        prev.map((s) => (s.id === cleanSaleId || s.id === saleId ? updatedSaleObj : s))
      );

      const batch = writeBatch(db);

      batch.update(doc(db, 'users', uid, 'sales', cleanSaleId), cleanData({
        total: newTotal,
        installmentValue: newInstallmentValue,
        status: newStatus,
        ...(knownPubSig || {}),
      }));

      batch.set(
        doc(db, 'publicContracts', cleanSaleId),
        buildPublicContractPayload(updatedSaleObj, uid, settings)
      );

      const amortInstId = crypto.randomUUID();
      const nextNumber =
        installments.filter((i) => i.saleId === cleanSaleId || i.saleId === saleId).length + 1;

      const amortInst = sanitizeInstallmentForFirestore(
        {
          id: amortInstId,
          saleId: cleanSaleId,
          client: sale.client,
          productName: `${sale.productName} (Amortização de Principal)`,
          number: nextNumber,
          total: Math.max(sale.installmentsCount, nextNumber),
          value: numAmount,
          dueDate: new Date().toISOString(),
          status: 'Pago',
          paidAt: new Date().toISOString(),
          paymentMethod: paymentMethod,
        },
        amortInstId
      );

      batch.set(doc(db, 'users', uid, 'installments', amortInstId), amortInst);

      if (isLiquidated) {
        const pending = installments.filter(
          (i) => (i.saleId === cleanSaleId || i.saleId === saleId) && i.status === 'Pendente'
        );
        pending.forEach((p) => {
          batch.delete(doc(db, 'users', uid, 'installments', p.id));
        });
        setInstallments((prev) => [
          ...prev.filter(
            (i) => !((i.saleId === cleanSaleId || i.saleId === saleId) && i.status === 'Pendente')
          ),
          amortInst,
        ]);
      } else {
        const pending = installments.filter(
          (i) => (i.saleId === cleanSaleId || i.saleId === saleId) && i.status === 'Pendente'
        );
        pending.forEach((p) => {
          batch.update(doc(db, 'users', uid, 'installments', p.id), {
            value: newInstallmentValue,
          });
        });
        setInstallments((prev) => [
          ...prev.map((i) =>
            (i.saleId === cleanSaleId || i.saleId === saleId) && i.status === 'Pendente'
              ? { ...i, value: newInstallmentValue }
              : i
          ),
          amortInst,
        ]);
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/sales/${saleId}/amortize`);
    }
  };

  const updateInstallmentDueDate = async (
    installmentId: string,
    newDueDateStr: string,
    scope: 'single' | 'following' = 'single'
  ): Promise<{ success: boolean; updatedCount: number }> => {
    if (!uid) return { success: false, updatedCount: 0 };
    const target = installments.find((i) => i.id === installmentId);
    if (!target || target.status !== 'Pendente') {
      return { success: false, updatedCount: 0 };
    }

    const parsed = parseDateSafe(newDueDateStr);
    if (!parsed) {
      return { success: false, updatedCount: 0 };
    }

    const buildClampedIso = (year: number, month1Based: number, day: number): string => {
      const lastDay = new Date(year, month1Based, 0).getDate();
      const safeDay = Math.min(Math.max(1, day), lastDay);
      return new Date(year, month1Based - 1, safeDay, 12, 0, 0).toISOString();
    };

    const updatesMap = new Map<string, string>();

    if (scope === 'following' && target.saleId) {
      const subsequentPending = installments
        .filter(
          (i) =>
            i.saleId === target.saleId &&
            i.status === 'Pendente' &&
            i.number >= target.number
        )
        .sort((a, b) => a.number - b.number);

      subsequentPending.forEach((inst, idx) => {
        const monthCursor = new Date(parsed.year, parsed.month - 1 + idx, 1);
        updatesMap.set(
          inst.id,
          buildClampedIso(monthCursor.getFullYear(), monthCursor.getMonth() + 1, parsed.day)
        );
      });
    } else {
      updatesMap.set(target.id, buildClampedIso(parsed.year, parsed.month, parsed.day));
    }

    if (updatesMap.size === 0) {
      return { success: false, updatedCount: 0 };
    }

    const prevInstallments = installments;
    const nextInstallments = installments.map((inst) =>
      updatesMap.has(inst.id) ? { ...inst, dueDate: updatesMap.get(inst.id)! } : inst
    );
    setInstallments(nextInstallments);
    saveUserCached(uid, 'installments', nextInstallments);

    try {
      const batch = writeBatch(db);
      updatesMap.forEach((isoDate, instId) => {
        batch.update(doc(db, 'users', uid, 'installments', instId), {
          dueDate: isoDate,
        });
      });
      await batch.commit();
      return { success: true, updatedCount: updatesMap.size };
    } catch (err: any) {
      console.error('Erro ao alterar vencimento da parcela:', err);
      if (err?.code !== 'unavailable') {
        setInstallments(prevInstallments);
        saveUserCached(uid, 'installments', prevInstallments);
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/installments/${installmentId}`);
        return { success: false, updatedCount: 0 };
      }
      return { success: true, updatedCount: updatesMap.size };
    }
  };

  const updateSaleFull = async (
    id: string,
    data: {
      productId?: string;
      productName?: string;
      productColor?: string;
      saleType?: SaleType;
      clientId?: string;
      client: string;
      clientPhone: string;
      clientCpf: string;
      clientRg?: string;
      clientAddress?: string;
      installments: number;
      saleDate?: string;
      firstDueDate?: string;
      percentageAdjustment: number;
      manualSalePrice: number;
      downPayment: number;
      isInterestOnly?: boolean;
      interestRate?: number;
      costPrice?: number;
      sellerName?: string;
      productImei?: string;
      paymentConfirmed?: boolean;
      warrantyText?: string;
      deviceBasePrice?: number;
      cardInstallments?: number;
      cardInstallmentValue?: number;
      cardTotalCharged?: number;
      cardDownPaymentMethod?: CardDownPaymentMethod;
      cardFinancedAmount?: number;
    },
    fallbackSale?: Partial<Sale>
  ): Promise<boolean> => {
    if (!uid) return false;
    const cleanId = (id || '').trim();
    let sale = sales.find(
      (s) => s.id === cleanId || s.id === id || String(s.id).trim() === cleanId
    );
    if (!sale && fallbackSale) {
      sale = fallbackSale as Sale;
    }
    if (!sale) {
      sale = {
        id: cleanId,
        productId: data.productId || '',
        productName: 'Produto Comercial',
        client: data.client,
        clientPhone: data.clientPhone,
        total: data.manualSalePrice,
        downPayment: data.downPayment,
        profit: 0,
        installmentsCount: data.installments,
        installmentValue: 0,
        date: data.saleDate || getLocalDateString(),
        status: 'Ativa',
        createdAt: new Date().toISOString(),
      };
    }

    const oldProductId = sale.productId;
    const newProductId = data.productId || oldProductId;
    const product = products.find((p) => p.id === newProductId);
    const customProductName = (data.productName || '').trim().slice(0, 200);
    const productName =
      customProductName ||
      (oldProductId !== newProductId ? product?.name : '') ||
      sale.productName ||
      product?.name ||
      'Produto Comercial';

    const resolvedSaleType: SaleType =
      data.saleType === 'pix' || data.saleType === 'credit_card' || data.saleType === 'crediario'
        ? data.saleType
        : sale.saleType || 'crediario';

    let finalTotal = 0;
    let downPayment = 0;
    let installmentsCount = 1;
    let installmentValue = 0;
    let nextStatus: 'Ativa' | 'Liquidada' = sale.status;
    let isInterestOnly = false;
    let interestRate = 0;
    let deviceBasePrice: number | undefined = undefined;
    let cardInstallments: number | undefined = undefined;
    let cardInstallmentValue: number | undefined = undefined;
    let cardTotalCharged: number | undefined = undefined;
    let cardDownPaymentMethod: CardDownPaymentMethod | undefined = undefined;
    let cardFinancedAmount: number | undefined = undefined;

    if (resolvedSaleType === 'pix') {
      finalTotal = Number(Math.max(0, Number(data.manualSalePrice) || sale.total || 0).toFixed(2));
      downPayment = finalTotal;
      installmentsCount = 1;
      installmentValue = finalTotal;
      nextStatus = 'Liquidada';
    } else if (resolvedSaleType === 'credit_card') {
      cardInstallments = Math.min(18, Math.max(1, Math.round(Number(data.cardInstallments) || 1)));
      deviceBasePrice = Number(
        Math.max(0, Number(data.deviceBasePrice ?? data.manualSalePrice) || sale.total || 0).toFixed(2)
      );
      downPayment = Number(Math.max(0, Number(data.downPayment) || 0).toFixed(2));
      const defaultFinanced = Math.max(0, Number((deviceBasePrice - downPayment).toFixed(2)));
      const rawTotal = Number(data.cardTotalCharged ?? data.manualSalePrice);
      cardTotalCharged = Number(
        (Number.isFinite(rawTotal) && rawTotal >= 0 ? rawTotal : downPayment + defaultFinanced).toFixed(2)
      );
      cardFinancedAmount =
        data.cardFinancedAmount !== undefined && Number.isFinite(Number(data.cardFinancedAmount))
          ? Number(Math.max(0, Number(data.cardFinancedAmount)).toFixed(2))
          : Number(Math.max(0, cardTotalCharged - downPayment).toFixed(2));
      cardInstallmentValue =
        data.cardInstallmentValue !== undefined && Number.isFinite(Number(data.cardInstallmentValue)) && Number(data.cardInstallmentValue) >= 0
          ? Number(Number(data.cardInstallmentValue).toFixed(2))
          : Number((cardFinancedAmount / cardInstallments).toFixed(2));
      if (downPayment > 0) {
        cardDownPaymentMethod =
          data.cardDownPaymentMethod === 'Dinheiro' || data.cardDownPaymentMethod === 'Outro'
            ? data.cardDownPaymentMethod
            : 'Pix';
      }
      finalTotal = cardTotalCharged;
      installmentsCount = cardInstallments;
      installmentValue = cardInstallmentValue;
      nextStatus = 'Liquidada';
    } else {
      const salePrice =
        data.manualSalePrice !== undefined && Number.isFinite(data.manualSalePrice) && data.manualSalePrice > 0
          ? data.manualSalePrice
          : product?.sale || sale.total || 0;

      const adjustAmount = (salePrice * (Number(data.percentageAdjustment) || 0)) / 100;
      finalTotal = Math.max(0, salePrice + adjustAmount);
      installmentsCount = Math.max(1, Number(data.installments) || 1);
      downPayment = Number.isFinite(data.downPayment) ? Math.max(0, data.downPayment) : 0;
      isInterestOnly = Boolean(data.isInterestOnly);
      interestRate = Number(data.interestRate) || 0;
      nextStatus = sale.saleType && sale.saleType !== 'crediario' ? 'Ativa' : sale.status;

      if (isInterestOnly) {
        installmentValue = finalTotal * (interestRate / 100);
      } else {
        const remainingToFinance = Math.max(0, finalTotal - downPayment);
        installmentValue = installmentsCount > 0 ? remainingToFinance / installmentsCount : 0;
      }
    }

    const costForProfit =
      data.costPrice !== undefined && Number.isFinite(data.costPrice)
        ? Math.max(0, data.costPrice)
        : sale.costPrice !== undefined
          ? Math.max(0, sale.costPrice)
          : 0;
    const profit = costForProfit > 0 ? Number((finalTotal - costForProfit).toFixed(2)) : 0;

    const defaultSeller =
      settings.userName && settings.userName.toLowerCase() !== 'nexus commerce'
        ? settings.userName
        : (settings.currentOperator === 'operator2' ? settings.op2Name : settings.op1Name) ||
          settings.userName ||
          'Operador';

    const resolvedProductImei =
      data.productImei !== undefined
        ? String(data.productImei).trim().slice(0, 64)
        : oldProductId !== newProductId
          ? (product?.imei || '').trim().slice(0, 64)
          : (sale.productImei || product?.imei || '').trim().slice(0, 64);

    const resolvedProductColor =
      data.productColor !== undefined
        ? String(data.productColor).trim().slice(0, 80)
        : oldProductId !== newProductId
          ? (product?.color || '').trim().slice(0, 80)
          : (sale.productColor || product?.color || '').trim().slice(0, 80);

    const updatedSaleDate = data.saleDate || sale.date || getLocalDateString();
    const cleanRg = (data.clientRg !== undefined ? data.clientRg : sale.clientRg || '').trim().slice(0, 40);
    const updatedSaleFields: Partial<Sale> = {
      saleType: resolvedSaleType,
      clientId: data.clientId !== undefined ? data.clientId : sale.clientId,
      client: (data.client || '').trim(),
      clientPhone: data.clientPhone || '',
      clientCpf: data.clientCpf || '',
      clientRg: cleanRg || undefined,
      clientAddress: data.clientAddress || '',
      total: finalTotal,
      downPayment,
      profit,
      installmentsCount,
      installmentValue,
      date: updatedSaleDate,
      status: nextStatus,
      isInterestOnly,
      interestRate,
      costPrice: costForProfit,
      productId: newProductId,
      productName,
      productColor: resolvedProductColor || undefined,
      productImei: resolvedProductImei || undefined,
      sellerName: data.sellerName || sale.sellerName || defaultSeller,
      paymentConfirmed: resolvedSaleType === 'pix' ? Boolean(data.paymentConfirmed ?? true) : undefined,
      warrantyText:
        data.warrantyText !== undefined
          ? String(data.warrantyText).trim().slice(0, 200) || undefined
          : sale.warrantyText,
      deviceBasePrice,
      cardInstallments,
      cardInstallmentValue,
      cardTotalCharged,
      cardDownPaymentMethod,
      cardFinancedAmount,
    };

    const knownPubSig = !hasCompleteSignature(sale) ? publicSignaturesRef.current.get(cleanId) : undefined;
    const fullUpdatedSale = sanitizeSaleForFirestore({ ...sale, ...(knownPubSig || {}), ...updatedSaleFields }, cleanId);
    if (!resolvedProductImei) {
      delete fullUpdatedSale.productImei;
    }
    if (!resolvedProductColor) {
      delete fullUpdatedSale.productColor;
    }
    if (!cleanRg) {
      delete fullUpdatedSale.clientRg;
    }
    if (resolvedSaleType === 'crediario') {
      delete fullUpdatedSale.paymentConfirmed;
      delete fullUpdatedSale.deviceBasePrice;
      delete fullUpdatedSale.cardInstallments;
      delete fullUpdatedSale.cardInstallmentValue;
      delete fullUpdatedSale.cardTotalCharged;
      delete fullUpdatedSale.cardDownPaymentMethod;
      delete fullUpdatedSale.cardFinancedAmount;
    } else if (resolvedSaleType === 'pix') {
      delete fullUpdatedSale.deviceBasePrice;
      delete fullUpdatedSale.cardInstallments;
      delete fullUpdatedSale.cardInstallmentValue;
      delete fullUpdatedSale.cardTotalCharged;
      delete fullUpdatedSale.cardDownPaymentMethod;
      delete fullUpdatedSale.cardFinancedAmount;
    } else if (resolvedSaleType === 'credit_card') {
      delete fullUpdatedSale.paymentConfirmed;
      if (downPayment <= 0) {
        delete fullUpdatedSale.cardDownPaymentMethod;
      }
    }

    setSales((prev) => {
      const exists = prev.some((s) => s.id === cleanId || s.id === id);
      const updated = exists
        ? prev.map((s) => (s.id === cleanId || s.id === id ? fullUpdatedSale : s))
        : [...prev, fullUpdatedSale];
      saveUserCached(uid, 'sales', updated);
      return updated;
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'sales', cleanId), fullUpdatedSale);

    if (oldProductId && newProductId && oldProductId !== newProductId) {
      const oldProd = products.find((p) => p.id === oldProductId);
      if (oldProd) {
        const restoredQty = (oldProd.quantity !== undefined ? oldProd.quantity : 0) + 1;
        batch.update(doc(db, 'users', uid, 'products', oldProductId), {
          quantity: restoredQty,
          status: 'Disponivel',
        });
        setProducts((prev) =>
          prev.map((p) =>
            p.id === oldProductId ? { ...p, quantity: restoredQty, status: 'Disponivel' } : p
          )
        );
      }
      if (product) {
        const newQty = Math.max(0, (product.quantity !== undefined ? product.quantity : 1) - 1);
        const newStatus = newQty === 0 ? 'Vendido' : 'Disponivel';
        batch.update(doc(db, 'users', uid, 'products', newProductId), {
          quantity: newQty,
          status: newStatus,
        });
        setProducts((prev) =>
          prev.map((p) =>
            p.id === newProductId ? { ...p, quantity: newQty, status: newStatus } : p
          )
        );
      }
    }

    const firstInst = installments.find(
      (i) => (i.saleId === cleanId || i.saleId === id || String(i.saleId).trim() === cleanId) && i.number === 1
    );
    const existingDue = firstInst?.dueDate ? getLocalDateString(firstInst.dueDate) : '';
    let effectiveFirstDue = existingDue || data.firstDueDate;

    if (resolvedSaleType !== 'crediario') {
      const saleInsts = installments.filter(
        (i) => i.saleId === cleanId || i.saleId === id || String(i.saleId).trim() === cleanId
      );
      if (saleInsts.length > 0) {
        saleInsts.forEach((inst) => {
          batch.delete(doc(db, 'users', uid, 'installments', inst.id));
        });
        setInstallments((prev) => {
          const next = prev.filter((i) => String(i.saleId).trim() !== cleanId && i.saleId !== id);
          saveUserCached(uid, 'installments', next);
          return next;
        });
      }
      batch.delete(doc(db, 'publicContracts', cleanId));
    } else {
      const dueDateChanged = Boolean(data.firstDueDate && existingDue && data.firstDueDate !== existingDue);
      const needsRegen =
        sale.saleType !== 'crediario' ||
        sale.installmentsCount !== installmentsCount ||
        Math.abs((sale.total || 0) - finalTotal) > 0.01 ||
        Boolean(sale.isInterestOnly) !== isInterestOnly ||
        (isInterestOnly && sale.interestRate !== interestRate) ||
        dueDateChanged;

      if (needsRegen && (data.firstDueDate || existingDue)) {
        const targetDueDateStr = data.firstDueDate || existingDue;
        const parsedDate = parseDateSafe(targetDueDateStr) || {
          year: new Date().getFullYear(),
          month: new Date().getMonth() + 1,
          day: new Date().getDate(),
        };
        const y = parsedDate.year;
        const m = parsedDate.month;
        const d = parsedDate.day;

        const existingPaid = installments.filter(
          (i) =>
            (i.saleId === cleanId || i.saleId === id || String(i.saleId).trim() === cleanId) &&
            i.status === 'Pago'
        );
        const paidNumbers = new Set(existingPaid.map((i) => i.number));

        installments
          .filter(
            (i) =>
              (i.saleId === cleanId || i.saleId === id || String(i.saleId).trim() === cleanId) &&
              i.status !== 'Pago'
          )
          .forEach((i) => {
            batch.delete(doc(db, 'users', uid, 'installments', i.id));
          });

        existingPaid.forEach((paidInst) => {
          batch.update(
            doc(db, 'users', uid, 'installments', paidInst.id),
            cleanData({
              client: (data.client || '').trim(),
              productName: productName,
              total: installmentsCount,
            })
          );
        });

        const newInstallmentsList: Installment[] = [];
        for (let i = 1; i <= installmentsCount; i++) {
          if (paidNumbers.has(i)) continue;

          const dueDate = new Date(y, m - 1 + (i - 1), d, 12, 0, 0);
          if (dueDate.getDate() !== d) dueDate.setDate(0);

          const instId = crypto.randomUUID();
          const newInst = sanitizeInstallmentForFirestore(
            {
              id: instId,
              saleId: cleanId,
              client: (data.client || '').trim(),
              productName: productName,
              number: i,
              total: installmentsCount,
              value: installmentValue,
              dueDate: dueDate.toISOString(),
              status: 'Pendente',
            },
            instId
          );
          newInstallmentsList.push(newInst);
          batch.set(doc(db, 'users', uid, 'installments', instId), newInst);
        }

        if (newInstallmentsList[0]?.dueDate) {
          effectiveFirstDue = newInstallmentsList[0].dueDate;
        }

        const updatedPaidList = existingPaid.map((p) => ({
          ...p,
          client: (data.client || '').trim(),
          productName: productName,
          total: installmentsCount,
        }));

        setInstallments((prev) => {
          const next = [
            ...prev.filter((i) => String(i.saleId).trim() !== cleanId && i.saleId !== id),
            ...updatedPaidList,
            ...newInstallmentsList,
          ];
          saveUserCached(uid, 'installments', next);
          return next;
        });
      } else {
        installments
          .filter((i) => i.saleId === cleanId || i.saleId === id || String(i.saleId).trim() === cleanId)
          .forEach((i) => {
            batch.update(
              doc(db, 'users', uid, 'installments', i.id),
              cleanData({
                client: (data.client || '').trim(),
                productName: productName,
              })
            );
          });

        setInstallments((prev) => {
          const next = prev.map((i) =>
            i.saleId === cleanId || i.saleId === id || String(i.saleId).trim() === cleanId
              ? { ...i, client: (data.client || '').trim(), productName }
              : i
          );
          saveUserCached(uid, 'installments', next);
          return next;
        });
      }

      batch.set(
        doc(db, 'publicContracts', cleanId),
        buildPublicContractPayload(fullUpdatedSale, uid, settings, effectiveFirstDue)
      );
    }

    try {
      await batch.commit();
      return true;
    } catch (err: any) {
      console.warn('Erro ao atualizar venda/contrato no lote, tentando persistência direta:', err);
      try {
        await setDoc(doc(db, 'users', uid, 'sales', cleanId), fullUpdatedSale);
        if (resolvedSaleType === 'crediario') {
          await setDoc(
            doc(db, 'publicContracts', cleanId),
            buildPublicContractPayload(fullUpdatedSale, uid, settings, effectiveFirstDue)
          );
        }
        return true;
      } catch (fallbackErr: any) {
        console.error('Falha no fallback de atualização do contrato:', fallbackErr);
        if (fallbackErr?.code !== 'unavailable') {
          handleFirestoreError(fallbackErr, OperationType.WRITE, `users/${uid}/sales/${cleanId}`);
        }
        return true;
      }
    }
  };

  const advanceInstallments = async (
    saleId: string,
    items: Array<{ id: string; discountPercentage: number }>,
    paymentMethod: string
  ) => {
    if (!uid) return;
    try {
      const cleanSaleId = (saleId || '').trim();
      const sale = sales.find((s) => s.id === cleanSaleId || s.id === saleId);
      if (!sale) return;

      const batch = writeBatch(db);
      const itemMap = new Map(items.map((item) => [item.id, item.discountPercentage]));

      const targetInstallments = installments.filter((i) => itemMap.has(i.id));
      if (targetInstallments.length === 0) return;

      const updatedInstallmentsMap = new Map<string, Partial<Installment>>();

      targetInstallments.forEach((inst) => {
        const discountPct = Number(itemMap.get(inst.id)) || 0;
        const origValue = Number(inst.value) || 0;
        const discountVal = Number(((origValue * discountPct) / 100).toFixed(2));
        const finalVal = Number(Math.max(0, origValue - discountVal).toFixed(2));

        const updateData: Partial<Installment> = {
          status: 'Pago',
          paidAt: new Date().toISOString(),
          paymentMethod: paymentMethod,
          value: finalVal,
          originalValue: origValue,
          discountPercentage: discountPct,
          discountAmount: discountVal,
          isAdvanced: true,
        };

        updatedInstallmentsMap.set(inst.id, updateData);
        batch.update(doc(db, 'users', uid, 'installments', inst.id), cleanData(updateData));
      });

      const targetIds = new Set(items.map((i) => i.id));
      const remainingPending = installments.filter(
        (i) => (i.saleId === cleanSaleId || i.saleId === saleId) && i.status === 'Pendente' && !targetIds.has(i.id)
      );
      const isNowLiquidated = remainingPending.length === 0;

      if (isNowLiquidated) {
        batch.update(doc(db, 'users', uid, 'sales', cleanSaleId), {
          status: 'Liquidada',
        });
        batch.update(doc(db, 'publicContracts', cleanSaleId), {
          status: 'Liquidada',
          updatedAt: new Date().toISOString(),
        });

        setSales((prev) =>
          prev.map((s) => (s.id === cleanSaleId || s.id === saleId ? { ...s, status: 'Liquidada' } : s))
        );
      }

      setInstallments((prev) =>
        prev.map((inst) => {
          if (updatedInstallmentsMap.has(inst.id)) {
            return { ...inst, ...updatedInstallmentsMap.get(inst.id) } as Installment;
          }
          return inst;
        })
      );

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/sales/${saleId}/advanceInstallments`);
    }
  };

  const closeMonthlyRegister = async (
    periodName: string,
    profit: number,
    totalSales: number,
    salesCount: number,
    extras?: {
      closedAt?: string;
      revenue?: number;
      capitalRecovery?: number;
      netProfit?: number;
      averageTicket?: number;
      entriesTotal?: number;
      installmentsTotal?: number;
      pendingOverdueAmount?: number;
      pendingOverdueCount?: number;
    }
  ) => {
    if (!uid) return;
    const id = crypto.randomUUID();
    const { closedAt: customClosedAt, ...restExtras } = extras || {};
    const newClosing = sanitizeClosingForFirestore(
      {
        id,
        closedAt: customClosedAt || new Date().toISOString(),
        periodName,
        profit,
        totalSales,
        salesCount,
        ...restExtras,
      },
      id
    );
    try {
      await setDoc(doc(db, 'users', uid, 'closings', id), newClosing);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/closings/${id}`);
    }
  };

  const deleteClosing = async (id: string) => {
    if (!uid) return;
    try {
      await deleteDoc(doc(db, 'users', uid, 'closings', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/closings/${id}`);
    }
  };

  const saveDigitalSignature = async (saleId: string, audit: SignatureAudit): Promise<boolean> => {
    try {
      const cleanId = (saleId || '').trim();
      if (!cleanId) return false;

      const sanitizedAudit = sanitizeSignatureAudit(audit);
      const signatureUpdates = cleanData({
        signature: sanitizedAudit,
        isSigned: true,
        signatureImage: sanitizedAudit?.signatureImage,
        signedAt: sanitizedAudit?.signedAt,
        signerIp: sanitizedAudit?.signerIp,
        signerUserAgent: sanitizedAudit?.signerUserAgent,
        signatureHash: sanitizedAudit?.signatureHash,
      });

      const isOwnedByCurrentUser = Boolean(uid && sales.some((s) => s.id === cleanId || s.id === saleId));

      if (uid && isOwnedByCurrentUser) {
        publicSignaturesRef.current.set(cleanId, signatureUpdates);
        setSales((prev) =>
          prev.map((s) =>
            s.id === cleanId || s.id === saleId || String(s.id).trim() === cleanId
              ? { ...s, ...signatureUpdates }
              : s
          )
        );
        const currentCached = loadUserCached<Sale[]>(uid, 'sales', []);
        const updatedCache = currentCached.map((s) =>
          s.id === cleanId || s.id === saleId || String(s.id).trim() === cleanId
            ? { ...s, ...signatureUpdates }
            : s
        );
        saveUserCached(uid, 'sales', updatedCache);

        const batch = writeBatch(db);
        batch.update(doc(db, 'users', uid, 'sales', cleanId), signatureUpdates);

        const matchedSale = sales.find((s) => s.id === cleanId || s.id === saleId);
        if (matchedSale) {
          const updatedSale = { ...matchedSale, ...signatureUpdates } as Sale;
          const firstInst = installments
            .filter((i) => i.saleId === cleanId)
            .sort((a, b) => a.number - b.number)[0];
          batch.set(
            doc(db, 'publicContracts', cleanId),
            buildPublicContractPayload(updatedSale, uid, settings, firstInst?.dueDate)
          );
        }

        const result = await Promise.race([
          batch.commit().then(() => 'synced' as const),
          new Promise<'queued'>((resolve) => setTimeout(() => resolve('queued'), 3500)),
        ]);

        if (result === 'queued') {
          console.warn('Assinatura enfileirada para sincronização offline.');
        }
        return true;
      }

      // Public external signing (?sign=<saleId>) without seller authentication
      await updateDoc(doc(db, 'publicContracts', cleanId), {
        ...signatureUpdates,
        updatedAt: new Date().toISOString(),
      });
      return true;
    } catch (err: any) {
      console.error('Erro ao salvar assinatura digital no Firestore:', err);
      if (err?.code === 'permission-denied') {
        handleFirestoreError(err, OperationType.UPDATE, `publicContracts/${saleId}`);
        return false;
      }
      if (err?.code !== 'unavailable') {
        return false;
      }
      return true;
    }
  };

  const resetDigitalSignature = async (saleId: string): Promise<boolean> => {
    if (!uid) return false;
    const cleanId = (saleId || '').trim();
    if (!cleanId) return false;

    const stripSignatureFromSale = (sale: Sale): Sale => {
      const next: Sale = { ...sale, isSigned: false };
      delete next.signature;
      delete next.signatureImage;
      delete next.signedAt;
      delete next.signerIp;
      delete next.signerUserAgent;
      delete next.signatureHash;
      return next;
    };

    try {
      publicSignaturesRef.current.delete(cleanId);
      let matchedSale = sales.find(
        (s) => s.id === cleanId || s.id === saleId || String(s.id).trim() === cleanId
      );

      if (!matchedSale) {
        const snap = await getDoc(doc(db, 'users', uid, 'sales', cleanId));
        if (snap.exists()) {
          matchedSale = { id: snap.id, ...snap.data() } as Sale;
        }
      }

      setSales((prev) =>
        prev.map((s) =>
          s.id === cleanId || s.id === saleId || String(s.id).trim() === cleanId
            ? stripSignatureFromSale(s)
            : s
        )
      );
      const currentCached = loadUserCached<Sale[]>(uid, 'sales', []);
      const updatedCache = currentCached.map((s) =>
        s.id === cleanId || s.id === saleId || String(s.id).trim() === cleanId
          ? stripSignatureFromSale(s)
          : s
      );
      saveUserCached(uid, 'sales', updatedCache);

      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid, 'sales', cleanId), {
        isSigned: false,
        signature: deleteField(),
        signatureImage: deleteField(),
        signedAt: deleteField(),
        signerIp: deleteField(),
        signerUserAgent: deleteField(),
        signatureHash: deleteField(),
      });

      if (matchedSale) {
        const unsignedSale = stripSignatureFromSale(matchedSale);
        const firstInst = installments
          .filter((i) => i.saleId === cleanId || i.saleId === saleId)
          .sort((a, b) => a.number - b.number)[0];
        batch.set(
          doc(db, 'publicContracts', cleanId),
          buildPublicContractPayload(unsignedSale, uid, settings, firstInst?.dueDate)
        );
      }

      const result = await Promise.race([
        batch.commit().then(() => 'synced' as const),
        new Promise<'queued'>((resolve) => setTimeout(() => resolve('queued'), 3500)),
      ]);

      if (result === 'queued') {
        console.warn('Reset de assinatura enfileirado para sincronização offline.');
      }
      return true;
    } catch (err: any) {
      console.error('Erro ao refazer assinatura digital no Firestore:', err);
      if (err?.code !== 'unavailable') {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/sales/${cleanId}`);
        return false;
      }
      return true;
    }
  };

  const updateSaleCostPrice = async (saleId: string, costPrice: number): Promise<boolean> => {
    if (!uid) return false;
    const cleanId = (saleId || '').trim();
    if (!cleanId) return false;

    const sale = sales.find(
      (s) => s.id === cleanId || s.id === saleId || String(s.id).trim() === cleanId
    );
    if (!sale) return false;

    const safeCost =
      Number.isFinite(Number(costPrice)) && Number(costPrice) > 0
        ? Number(Number(costPrice).toFixed(2))
        : 0;

    let newProfit = 0;
    if (safeCost > 0) {
      if (sale.isInterestOnly) {
        const saleInsts = installments.filter(
          (i) => i.saleId === cleanId || i.saleId === saleId || String(i.saleId).trim() === cleanId
        );
        const interestTotal = saleInsts.reduce((acc, i) => acc + (Number(i.value) || 0), 0);
        newProfit = Number(((Number(sale.total) || 0) + interestTotal - safeCost).toFixed(2));
      } else {
        newProfit = Number(((Number(sale.total) || 0) - safeCost).toFixed(2));
      }
    }

    const updatedSales = sales.map((s) =>
      s.id === cleanId || s.id === saleId || String(s.id).trim() === cleanId
        ? { ...s, costPrice: safeCost, profit: newProfit }
        : s
    );
    setSales(updatedSales);
    saveUserCached(uid, 'sales', updatedSales);

    try {
      await updateDoc(doc(db, 'users', uid, 'sales', cleanId), {
        costPrice: safeCost,
        profit: newProfit,
      });
      return true;
    } catch (err: any) {
      console.error('Erro ao atualizar valor pago no aparelho:', err);
      if (err?.code !== 'unavailable') {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/sales/${cleanId}`);
        return false;
      }
      return true;
    }
  };


  const refreshIdfaceConfigStatus = useCallback(async (): Promise<IdfaceConfigStatus | null> => {
    if (!uid) return null;
    try {
      const status = await fetchIdfaceConfigStatus();
      setIdfaceConfigStatus(status);
      return status;
    } catch {
      return null;
    }
  }, [uid]);

  useEffect(() => {
    if (!uid || isInitialLoading) return;
    void refreshIdfaceConfigStatus();
  }, [uid, isInitialLoading, refreshIdfaceConfigStatus]);

  const generateIdfaceQueueLink = useCallback(
    async (payload?: {
      nome?: string;
      cpf?: string;
      telefone?: string;
      email?: string;
      validadeHoras?: number;
    }): Promise<IdfaceRegistration> => {
      if (!uid) {
        throw new IdfaceHttpError(401, 'Usuário não autenticado.');
      }

      const apiRes = await createIdfaceCadastro({
        ...(payload?.nome ? { nome: payload.nome } : {}),
        ...(payload?.cpf ? { cpf: payload.cpf } : {}),
        ...(payload?.telefone ? { telefone: payload.telefone } : {}),
        ...(payload?.email ? { email: payload.email } : {}),
        validade_horas: payload?.validadeHoras || 72,
      });

      const nowIso = new Date().toISOString();
      const regId = apiRes.cadastro_id.trim();
      const regDoc = sanitizeIdfaceRegistrationForFirestore(
        {
          id: regId,
          cadastroId: regId,
          referencia: apiRes.referencia,
          link: apiRes.link,
          verificationStatus: apiRes.status || 'pendente',
          approvalStatus: 'pendente',
          name: payload?.nome,
          cpf: payload?.cpf,
          phone: payload?.telefone,
          email: payload?.email,
          expiresAt: apiRes.expires_at,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        regId
      );

      setIdfaceRegistrations((prev) => {
        const next = [regDoc, ...prev.filter((item) => item.id !== regId)];
        saveUserCached(uid, 'idfaceRegistrations', next);
        return next;
      });

      try {
        await setDoc(doc(db, 'users', uid, 'idfaceRegistrations', regId), regDoc);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/idfaceRegistrations/${regId}`);
      }

      return regDoc;
    },
    [uid]
  );

  const approveIdfaceRegistration = useCallback(
    async (regId: string): Promise<Client> => {
      if (!uid) {
        throw new IdfaceHttpError(401, 'Usuário não autenticado.');
      }

      const reg = idfaceRegistrationsRef.current.find(
        (r) => r.id === regId || r.cadastroId === regId
      );
      if (!reg) {
        throw new Error('Cadastro IDface não encontrado na fila.');
      }

      const nowIso = new Date().toISOString();
      const normalizedCpf = (reg.cpf || '').replace(/\D/g, '');
      const existingClient = clientsRef.current.find(
        (c) =>
          !c.id.startsWith('legacy::') &&
          ((reg.approvedClientId && c.id === reg.approvedClientId) ||
            (reg.cadastroId && c.idfaceCadastroId === reg.cadastroId) ||
            (normalizedCpf.length === 11 && (c.cpf || '').replace(/\D/g, '') === normalizedCpf))
      );

      let savedClient: Client | null = null;

      if (existingClient) {
        const clientPatch: Partial<Client> = {
          ...(reg.name && reg.name.trim() ? { name: reg.name.trim() } : {}),
          ...(reg.cpf && reg.cpf.trim() ? { cpf: reg.cpf.trim() } : {}),
          ...(reg.rg && reg.rg.trim() ? { rg: reg.rg.trim() } : {}),
          ...(reg.phone && reg.phone.trim() ? { phone: reg.phone.trim() } : {}),
          ...(reg.email && reg.email.trim() ? { email: reg.email.trim() } : {}),
          ...(reg.address && reg.address.trim() ? { address: reg.address.trim() } : {}),
          ...(reg.income && reg.income.trim() ? { income: reg.income.trim() } : {}),
          idfaceCadastroId: reg.cadastroId,
          idfaceCadastroLink: reg.link,
          idfaceStatus: reg.verificationStatus || 'concluido',
          ...(reg.faceScore !== undefined ? { idfaceFaceScore: reg.faceScore } : {}),
          idfaceUpdatedAt: nowIso,
        };
        await updateClient(existingClient.id, clientPatch);
        savedClient = {
          ...existingClient,
          ...clientPatch,
          updatedAt: nowIso,
        };
      } else {
        savedClient = await addClient({
          name: (reg.name && reg.name.trim()) || `Cliente IDface ${reg.cadastroId.slice(0, 6)}`,
          cpf: reg.cpf,
          rg: reg.rg,
          phone: reg.phone || '',
          email: reg.email,
          address: reg.address,
          income: reg.income,
          idfaceCadastroId: reg.cadastroId,
          idfaceCadastroLink: reg.link,
          idfaceStatus: reg.verificationStatus || 'concluido',
          idfaceFaceScore: reg.faceScore,
          idfaceUpdatedAt: nowIso,
        });
      }

      if (!savedClient) {
        throw new Error('Não foi possível salvar o cliente aprovado na base.');
      }

      const regPatch = cleanData({
        approvalStatus: 'aprovado' as const,
        approvedClientId: savedClient.id,
        approvedAt: nowIso,
        updatedAt: nowIso,
      });

      const updatedReg = sanitizeIdfaceRegistrationForFirestore(
        {
          ...reg,
          ...regPatch,
        },
        reg.id
      );

      setIdfaceRegistrations((prev) => {
        const next = prev.map((item) => (item.id === reg.id ? updatedReg : item));
        saveUserCached(uid, 'idfaceRegistrations', next);
        return next;
      });

      try {
        await updateDoc(doc(db, 'users', uid, 'idfaceRegistrations', reg.id), regPatch);
      } catch {
        await setDoc(doc(db, 'users', uid, 'idfaceRegistrations', reg.id), updatedReg);
      }

      return savedClient;
    },
    [uid, addClient, updateClient]
  );

  const rejectIdfaceRegistration = useCallback(
    async (regId: string): Promise<void> => {
      if (!uid) {
        throw new IdfaceHttpError(401, 'Usuário não autenticado.');
      }
      const reg = idfaceRegistrationsRef.current.find(
        (r) => r.id === regId || r.cadastroId === regId
      );
      if (!reg) return;

      const nowIso = new Date().toISOString();
      const regPatch = cleanData({
        approvalStatus: 'recusado' as const,
        rejectedAt: nowIso,
        updatedAt: nowIso,
      });

      const updatedReg = sanitizeIdfaceRegistrationForFirestore(
        {
          ...reg,
          ...regPatch,
        },
        reg.id
      );

      setIdfaceRegistrations((prev) => {
        const next = prev.map((item) => (item.id === reg.id ? updatedReg : item));
        saveUserCached(uid, 'idfaceRegistrations', next);
        return next;
      });

      try {
        await updateDoc(doc(db, 'users', uid, 'idfaceRegistrations', reg.id), regPatch);
      } catch {
        await setDoc(doc(db, 'users', uid, 'idfaceRegistrations', reg.id), updatedReg);
      }
    },
    [uid]
  );

  const generateIdfacePreRegistration = useCallback(
    async (clientInput: Client): Promise<{
      client: Client;
      cadastroId: string;
      link: string;
      status: string;
    }> => {
      if (!uid) {
        throw new IdfaceHttpError(401, 'Usuário não autenticado.');
      }

      let targetClient = clientInput;
      if (targetClient.id.startsWith('legacy::')) {
        const created = await addClient({
          name: targetClient.name,
          cpf: targetClient.cpf,
          rg: targetClient.rg,
          phone: targetClient.phone || '',
          email: targetClient.email,
          address: targetClient.address,
          income: targetClient.income,
          notes: targetClient.notes,
          documentFront: targetClient.documentFront,
          documentBack: targetClient.documentBack,
          deliveryProof: targetClient.deliveryProof,
        });
        if (!created) {
          throw new Error('Não foi possível salvar a ficha do cliente antes de gerar o link.');
        }
        targetClient = created;
      }

      const apiRes = await createIdfaceCadastro({
        id: targetClient.id,
        nome: targetClient.name,
        cpf: targetClient.cpf,
        telefone: targetClient.phone,
        email: targetClient.email,
      });

      const nowIso = new Date().toISOString();
      const idfacePatch: Partial<Client> = {
        idfaceCadastroId: apiRes.cadastro_id,
        idfaceCadastroLink: apiRes.link,
        idfaceStatus: apiRes.status || 'pendente',
        idfaceUpdatedAt: nowIso,
      };

      await updateClient(targetClient.id, idfacePatch);

      const updatedClient = {
        ...targetClient,
        ...idfacePatch,
        updatedAt: nowIso,
      };

      return {
        client: updatedClient,
        cadastroId: apiRes.cadastro_id,
        link: apiRes.link,
        status: apiRes.status || 'pendente',
      };
    },
    [uid, addClient, updateClient]
  );

  const generateIdfaceContract = useCallback(
    async (
      sale: Sale,
      clientRecord?: Client | null
    ): Promise<{
      sale: Sale;
      contratoId: string;
      link: string;
      status: string;
    }> => {
      if (!uid) {
        throw new IdfaceHttpError(401, 'Usuário não autenticado.');
      }

      const matchedClient =
        clientRecord ||
        (sale.clientId
          ? clientsRef.current.find((c) => c.id === sale.clientId)
          : undefined) ||
        clientsRef.current.find(
          (c) => c.name.trim().toLowerCase() === (sale.client || '').trim().toLowerCase()
        ) ||
        null;

      const hasConcludedCadastro = Boolean(
        matchedClient?.idfaceCadastroId &&
          isIdfaceCadastroConcluded(matchedClient?.idfaceStatus)
      );

      const cleanId = (sale.id || '').substring(0, 8).toUpperCase();
      const titulo = `Contrato CT-${cleanId} - ${sale.productName || 'Aparelho'}`.slice(0, 200);
      const conteudo = buildCleanContractHtmlForIdface(
        sale,
        settingsRef.current,
        installmentsRef.current,
        matchedClient
      );

      const apiRes = await createIdfaceContrato({
        referencia: sale.id,
        titulo,
        conteudo,
        ...(hasConcludedCadastro
          ? { cadastro_id: matchedClient!.idfaceCadastroId }
          : {
              signatario: {
                nome: matchedClient?.name || sale.client,
                cpf: sale.clientCpf || matchedClient?.cpf,
                telefone: sale.clientPhone || matchedClient?.phone,
                email: matchedClient?.email,
              },
            }),
      });

      const nowIso = new Date().toISOString();
      const salePatch: Partial<Sale> = {
        idfaceContratoId: apiRes.contrato_id,
        idfaceContratoLink: apiRes.link,
        idfaceStatus: apiRes.status || 'pendente',
        idfaceUpdatedAt: nowIso,
      };

      const cleanSaleId = (sale.id || '').trim();
      const updatedSale = sanitizeSaleForFirestore(
        {
          ...sale,
          ...salePatch,
        },
        cleanSaleId
      );

      const nextSales = salesRef.current.map((s) =>
        s.id === cleanSaleId || s.id === sale.id ? updatedSale : s
      );
      setSales(nextSales);
      saveUserCached(uid, 'sales', nextSales);

      try {
        await updateDoc(doc(db, 'users', uid, 'sales', cleanSaleId), cleanData(salePatch));
      } catch {
        await setDoc(doc(db, 'users', uid, 'sales', cleanSaleId), updatedSale);
      }

      return {
        sale: updatedSale,
        contratoId: apiRes.contrato_id,
        link: apiRes.link,
        status: apiRes.status || 'pendente',
      };
    },
    [uid]
  );

  const syncIdfaceRecords = useCallback(
    async (options?: {
      clientId?: string;
      saleId?: string;
      forceRefresh?: boolean;
    }): Promise<{
      updatedClientsCount: number;
      updatedRegistrationsCount: number;
      updatedSalesCount: number;
    }> => {
      if (!uid) {
        return { updatedClientsCount: 0, updatedRegistrationsCount: 0, updatedSalesCount: 0 };
      }

      const currentClients = clientsRef.current.filter((c) => !c.id.startsWith('legacy::'));
      const currentRegs = idfaceRegistrationsRef.current;
      const currentSales = salesRef.current;

      const cadastrosQueryMap = new Map<string, { clientId?: string; cadastroId?: string }>();
      if (options?.clientId) {
        currentClients
          .filter((c) => c.id === options.clientId)
          .forEach((c) => {
            cadastrosQueryMap.set(c.idfaceCadastroId || c.id, {
              clientId: c.id,
              cadastroId: c.idfaceCadastroId,
            });
          });
      } else {
        currentRegs.forEach((r) => {
          cadastrosQueryMap.set(r.cadastroId, {
            clientId: r.referencia,
            cadastroId: r.cadastroId,
          });
        });
        currentClients.forEach((c) => {
          const key = c.idfaceCadastroId || c.id;
          if (!cadastrosQueryMap.has(key)) {
            cadastrosQueryMap.set(key, {
              clientId: c.id,
              cadastroId: c.idfaceCadastroId,
            });
          }
        });
      }

      const cadastrosQuery = Array.from(cadastrosQueryMap.values());

      const contratosQuery = options?.saleId
        ? currentSales
            .filter((s) => s.id === options.saleId)
            .map((s) => ({ saleId: s.id, contratoId: s.idfaceContratoId }))
        : currentSales
            .filter((s) => !s.saleType || s.saleType === 'crediario')
            .map((s) => ({ saleId: s.id, contratoId: s.idfaceContratoId }));

      const syncRes = await syncIdfaceUpdates({
        cadastros: cadastrosQuery,
        contratos: contratosQuery,
        forceRefresh: Boolean(options?.forceRefresh),
      });

      if (syncRes.configStatus) {
        setIdfaceConfigStatus(syncRes.configStatus);
      }

      let updatedRegistrationsCount = 0;
      const regsUpdatesToApply: IdfaceRegistration[] = [];

      for (const item of syncRes.cadastros || []) {
        if (!item.cadastroId) continue;
        const matchedReg = idfaceRegistrationsRef.current.find(
          (r) => r.cadastroId === item.cadastroId || r.id === item.cadastroId
        );
        if (!matchedReg) continue;

        const alertsChanged =
          JSON.stringify(item.alerts || []) !== JSON.stringify(matchedReg.alerts || []);
        const changed =
          (item.status && item.status !== matchedReg.verificationStatus) ||
          (item.name && item.name.trim() !== (matchedReg.name || '')) ||
          (item.cpf && item.cpf.trim() !== (matchedReg.cpf || '')) ||
          (item.rg && item.rg.trim() !== (matchedReg.rg || '')) ||
          (item.phone && item.phone.trim() !== (matchedReg.phone || '')) ||
          (item.email && item.email.trim() !== (matchedReg.email || '')) ||
          (item.address && item.address.trim() !== (matchedReg.address || '')) ||
          (item.income && item.income.trim() !== (matchedReg.income || '')) ||
          (item.link && item.link.trim() !== matchedReg.link) ||
          (item.expiresAt && item.expiresAt !== matchedReg.expiresAt) ||
          (item.faceScore !== undefined && item.faceScore !== matchedReg.faceScore) ||
          alertsChanged;

        if (!changed) continue;

        const nextReg = sanitizeIdfaceRegistrationForFirestore(
          {
            ...matchedReg,
            verificationStatus: item.status || matchedReg.verificationStatus,
            name: item.name?.trim() || matchedReg.name,
            cpf: item.cpf?.trim() || matchedReg.cpf,
            rg: item.rg?.trim() || matchedReg.rg,
            phone: item.phone?.trim() || matchedReg.phone,
            email: item.email?.trim() || matchedReg.email,
            address: item.address?.trim() || matchedReg.address,
            income: item.income?.trim() || matchedReg.income,
            link: item.link?.trim() || matchedReg.link,
            expiresAt: item.expiresAt || matchedReg.expiresAt,
            faceScore: item.faceScore !== undefined ? item.faceScore : matchedReg.faceScore,
            alerts: item.alerts && item.alerts.length > 0 ? item.alerts : matchedReg.alerts,
            updatedAt: item.updatedAt || new Date().toISOString(),
          },
          matchedReg.id
        );
        regsUpdatesToApply.push(nextReg);
      }

      if (regsUpdatesToApply.length > 0) {
        const updatedMap = new Map(regsUpdatesToApply.map((r) => [r.id, r]));
        setIdfaceRegistrations((prev) => {
          const next = prev.map((item) => updatedMap.get(item.id) || item);
          saveUserCached(uid, 'idfaceRegistrations', next);
          return next;
        });
        for (const regDoc of regsUpdatesToApply) {
          try {
            await setDoc(doc(db, 'users', uid, 'idfaceRegistrations', regDoc.id), regDoc);
          } catch (err) {
            console.warn(`Falha ao persistir fila IDface ${regDoc.id}:`, err);
          }
        }
        updatedRegistrationsCount = regsUpdatesToApply.length;
      }

      let updatedClientsCount = 0;
      for (const item of syncRes.cadastros || []) {
        const matched = clientsRef.current.find(
          (c) =>
            !c.id.startsWith('legacy::') &&
            ((item.clientId && c.id === item.clientId) ||
              (item.cadastroId && c.idfaceCadastroId === item.cadastroId))
        );
        if (!matched) continue;

        const nextPatch: Partial<Client> = {};
        if (item.cadastroId && item.cadastroId !== matched.idfaceCadastroId) {
          nextPatch.idfaceCadastroId = item.cadastroId;
        }
        if (item.link && item.link !== matched.idfaceCadastroLink) {
          nextPatch.idfaceCadastroLink = item.link;
        }
        if (item.status && item.status !== matched.idfaceStatus) {
          nextPatch.idfaceStatus = item.status;
        }
        if (item.name && item.name.trim() && item.name.trim() !== matched.name) {
          nextPatch.name = item.name.trim();
        }
        if (item.cpf && item.cpf.trim() && item.cpf.trim() !== (matched.cpf || '')) {
          nextPatch.cpf = item.cpf.trim();
        }
        if (item.rg && item.rg.trim() && item.rg.trim() !== (matched.rg || '')) {
          nextPatch.rg = item.rg.trim();
        }
        if (item.phone && item.phone.trim() && item.phone.trim() !== (matched.phone || '')) {
          nextPatch.phone = item.phone.trim();
        }
        if (item.email && item.email.trim() && item.email.trim() !== (matched.email || '')) {
          nextPatch.email = item.email.trim();
        }
        if (item.address && item.address.trim() && item.address.trim() !== (matched.address || '')) {
          nextPatch.address = item.address.trim();
        }
        if (item.income && item.income.trim() && item.income.trim() !== (matched.income || '')) {
          nextPatch.income = item.income.trim();
        }
        if (
          item.faceScore !== undefined &&
          Number.isFinite(item.faceScore) &&
          item.faceScore !== matched.idfaceFaceScore
        ) {
          nextPatch.idfaceFaceScore = item.faceScore;
        }

        if (Object.keys(nextPatch).length > 0) {
          nextPatch.idfaceUpdatedAt = item.updatedAt || new Date().toISOString();
          await updateClient(matched.id, nextPatch);
          updatedClientsCount += 1;
        }
      }

      let updatedSalesCount = 0;
      for (const item of syncRes.contratos || []) {
        const matched = salesRef.current.find(
          (s) =>
            (item.saleId && s.id === item.saleId) ||
            (item.contratoId && s.idfaceContratoId === item.contratoId)
        );
        if (!matched) continue;

        const nextPatch: Partial<Sale> = {};
        if (item.contratoId && item.contratoId !== matched.idfaceContratoId) {
          nextPatch.idfaceContratoId = item.contratoId;
        }
        if (item.link && item.link !== matched.idfaceContratoLink) {
          nextPatch.idfaceContratoLink = item.link;
        }
        if (item.status && item.status !== matched.idfaceStatus) {
          nextPatch.idfaceStatus = item.status;
        }
        if (item.status === 'assinado' && !matched.isSigned) {
          nextPatch.isSigned = true;
          nextPatch.signedAt = item.signedAt || item.updatedAt || new Date().toISOString();
        }

        if (Object.keys(nextPatch).length > 0) {
          nextPatch.idfaceUpdatedAt = item.updatedAt || new Date().toISOString();
          const cleanSaleId = (matched.id || '').trim();
          const updatedSale = sanitizeSaleForFirestore(
            {
              ...matched,
              ...nextPatch,
            },
            cleanSaleId
          );
          setSales((prev) => {
            const next = prev.map((s) => (s.id === cleanSaleId || s.id === matched.id ? updatedSale : s));
            saveUserCached(uid, 'sales', next);
            return next;
          });
          try {
            await updateDoc(doc(db, 'users', uid, 'sales', cleanSaleId), cleanData(nextPatch));
          } catch {
            await setDoc(doc(db, 'users', uid, 'sales', cleanSaleId), updatedSale);
          }
          updatedSalesCount += 1;
        }
      }

      if (options?.forceRefresh && syncRes.syncError) {
        throw new IdfaceHttpError(syncRes.syncError.statusCode, syncRes.syncError.message);
      }

      return { updatedClientsCount, updatedRegistrationsCount, updatedSalesCount };
    },
    [uid, updateClient]
  );

  // Automaticamente sincroniza atualizações pendentes do webhook IDface ao abrir logado ou retornar à aba
  useEffect(() => {
    if (!uid || isInitialLoading) {
      if (!uid) {
        lastAutoSyncUidRef.current = null;
      }
      return;
    }

    const runSilentAutoSync = () => {
      const now = Date.now();
      if (now - lastIdfaceSyncAtRef.current < 15000) return;
      lastIdfaceSyncAtRef.current = now;
      void syncIdfaceRecords({ forceRefresh: false }).catch(() => {
        // Silent auto-sync: server or secret might not be configured yet
      });
    };

    if (lastAutoSyncUidRef.current !== uid) {
      lastAutoSyncUidRef.current = uid;
      runSilentAutoSync();
    }

    const onVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      runSilentAutoSync();
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [uid, isInitialLoading, syncIdfaceRecords]);

  return {
    clients,
    idfaceRegistrations,
    idfaceConfigStatus,
    products,
    sales,
    installments,
    closings,
    settings,
    setSettings: saveSettings,
    addClient,
    updateClient,
    deleteClientProfile,
    addProduct,
    addProductsBatch,
    deleteProduct,
    registerSale,
    payInstallment,
    amortizeSale,
    advanceInstallments,
    updateInstallmentDueDate,
    updateSaleFull,
    updateSaleCostPrice,
    updateProduct,
    setInstallments,
    deleteSale,
    deleteClient,
    closeMonthlyRegister,
    deleteClosing,
    saveDigitalSignature,
    resetDigitalSignature,
    syncPublicContract,
    syncSaleSignatureFromPublic,
    refreshIdfaceConfigStatus,
    generateIdfaceQueueLink,
    approveIdfaceRegistration,
    rejectIdfaceRegistration,
    generateIdfacePreRegistration,
    generateIdfaceContract,
    syncIdfaceRecords,
    isInitialLoading,
    migrationState,
    retryLegacyMigration,
  };
}
