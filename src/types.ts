/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Product {
  id: string;
  name: string;
  color?: string;
  cost: number;
  sale: number;
  category: string;
  imei?: string;
  status: 'Disponivel' | 'Vendido';
  photo?: string;
  createdAt: string;
  quantity?: number;
}

export interface Installment {
  id: string;
  saleId: string;
  client: string;
  productName: string;
  number: number;
  total: number;
  value: number;
  dueDate: string;
  status: 'Pendente' | 'Pago';
  paidAt?: string;
  paymentMethod?: string;
  originalValue?: number;
  discountPercentage?: number;
  discountAmount?: number;
  isAdvanced?: boolean;
}

export interface SignatureAudit {
  signed: boolean;
  signatureImage?: string; // Imagem em Base64 PNG do traço desenhado
  signedAt?: string; // Timestamp ISO exato
  signedAtFormatted?: string; // Data e hora formatada (DD/MM/AAAA às HH:mm:ss)
  signerName?: string;
  signerCpf?: string;
  signerIp?: string; // Endereço IP público do cliente
  signerUserAgent?: string; // Informações do navegador / dispositivo
  signatureHash?: string; // Hash criptográfico de validação e integridade
  acceptedTerms?: boolean; // Confirmação do checkbox de aceite
  authMethod?: string; // Método de autenticação jurídica
}

export type SaleType = 'pix' | 'credit_card' | 'crediario';
export type CardDownPaymentMethod = 'Pix' | 'Dinheiro' | 'Outro';

export interface Client {
  id: string;
  name: string;
  cpf?: string;
  rg?: string;
  phone: string;
  email?: string;
  address?: string;
  income?: string;
  notes?: string;
  documentFront?: string;
  documentBack?: string;
  deliveryProof?: string;
  idfaceCadastroId?: string;
  idfaceCadastroLink?: string;
  idfaceStatus?: string;
  idfaceFaceScore?: number;
  idfaceUpdatedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export type IdfaceApprovalStatus = 'pendente' | 'aprovado' | 'recusado';

export interface IdfaceRegistration {
  id: string;
  cadastroId: string;
  referencia?: string;
  link: string;
  verificationStatus: string;
  approvalStatus: IdfaceApprovalStatus;
  name?: string;
  cpf?: string;
  rg?: string;
  phone?: string;
  email?: string;
  address?: string;
  income?: string;
  faceScore?: number;
  alerts?: string[];
  expiresAt?: string;
  approvedClientId?: string;
  approvedAt?: string;
  rejectedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Sale {
  id: string;
  productId: string;
  productName: string;
  productColor?: string;
  productImei?: string;
  saleType?: SaleType;
  clientId?: string;
  client: string;
  clientPhone: string;
  clientCpf?: string;
  clientRg?: string;
  total: number;
  downPayment: number;
  profit: number;
  installmentsCount: number;
  installmentValue: number;
  date: string;
  status: 'Ativa' | 'Liquidada';
  createdAt: string;
  isInterestOnly?: boolean;
  interestRate?: number;
  clientAddress?: string;
  costPrice?: number;
  sellerName?: string;
  paymentConfirmed?: boolean;
  warrantyText?: string;
  deviceBasePrice?: number;
  cardInstallments?: number;
  cardInstallmentValue?: number;
  cardTotalCharged?: number;
  cardDownPaymentMethod?: CardDownPaymentMethod;
  cardFinancedAmount?: number;
  signature?: SignatureAudit;
  isSigned?: boolean;
  signatureImage?: string;
  signedAt?: string;
  signerIp?: string;
  signerUserAgent?: string;
  signatureHash?: string;
  idfaceContratoId?: string;
  idfaceContratoLink?: string;
  idfaceStatus?: string;
  idfaceUpdatedAt?: string;
}

export interface Settings {
  userName: string;
  userRole: string;
  userFunction?: string;
  userEmail: string;
  profilePhoto?: string;
  pixName: string;
  pixKey: string;
  pixType: string;
  companyName: string;
  companyDocument?: string;
  companyPhone?: string;
  companyAddress?: string;
  city?: string;
  currency: string;
  language: string;
  theme: 'dark' | 'light';
  whatsappTemplate?: string;
  currentOperator?: 'operator1' | 'operator2';
  capitalSyncV2?: boolean;
  idfaceStoreLink?: string;
  op1Name?: string;
  op1Role?: string;
  op1Function?: string;
  op1Email?: string;
  op1Photo?: string;
  op1PixName?: string;
  op1PixKey?: string;
  op1PixType?: string;
  op2Name?: string;
  op2Role?: string;
  op2Function?: string;
  op2Email?: string;
  op2Photo?: string;
  op2PixName?: string;
  op2PixKey?: string;
  op2PixType?: string;
}

export interface Closing {
  id: string;
  closedAt: string;
  periodName: string;
  profit: number;
  totalSales: number;
  salesCount: number;
  revenue?: number;
  capitalRecovery?: number;
  netProfit?: number;
  averageTicket?: number;
  entriesTotal?: number;
  installmentsTotal?: number;
  pendingOverdueAmount?: number;
  pendingOverdueCount?: number;
}

