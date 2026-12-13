import { Fragment, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  DollarSign,
  Zap,
  FileText,
  ShoppingBag,
  Search,
  AlertCircle,
  Calendar,
  CheckCircle2,
  ShieldCheck,
  PenTool,
  ChevronDown,
  Minus,
  Download,
  Pencil,
  Trash2,
  MessageCircle,
  Check,
  UserPlus,
  QrCode,
  CreditCard,
  Receipt,
  User,
  MoreHorizontal,
  Plus,
  Upload,
  FileCheck2,
} from 'lucide-react';
import { Client, Installment, Product, Sale, SaleType, CardDownPaymentMethod, Settings } from '../../types';
import { extractDueDay, formatLocalDateBR, getLocalDateString, getFutureLocalDateString, parseDateToMidnight } from '../../lib/dateUtils';
import { getSystemSellerName } from '../../lib/pdfGenerator';
import {
  CLIENT_ATTACHMENT_SLOTS,
  ClientAttachmentKey,
  compressDocumentImage,
  getClientAttachmentCount,
} from '../../lib/attachmentUtils';

interface SalesViewProps {
  sales: Sale[];
  filteredSales: Sale[];
  products: Product[];
  clients: Client[];
  installments: Installment[];
  settings: Settings;
  searchTerm: string;
  setSearchTerm: (val: string) => void;
  filterStatus: 'Todos' | 'Atrasados' | 'Hoje';
  setFilterStatus: (val: 'Todos' | 'Atrasados' | 'Hoje') => void;
  showSaleForm: boolean;
  setShowSaleForm: (val: boolean) => void;
  saleToEdit: Sale | null;
  setSaleToEdit: (sale: Sale | null) => void;
  saleFormSelectedProductId: string;
  setSaleFormSelectedProductId: (val: string) => void;
  saleFormCostPrice: string | number;
  setSaleFormCostPrice: (val: string | number) => void;
  saleFormSalePrice: string | number;
  setSaleFormSalePrice: (val: string | number) => void;
  isInterestOnlyForm: boolean;
  setIsInterestOnlyForm: (val: boolean) => void;
  interestRateForm: string | number;
  setInterestRateForm: (val: string | number) => void;
  expandedSaleId: string | null;
  setExpandedSaleId: (id: string | null) => void;
  todayTime: Date;
  money: (val: number) => string;
  onQuickPayment: () => void;
  onQuickAdvance: () => void;
  onDownloadReportPDF: () => void;
  onRegisterSale: (data: any) => Promise<Sale | null>;
  onUpdateSaleFull: (id: string, data: any, oldSale: Sale) => Promise<boolean>;
  onNavigateToNewClient: () => void;
  preselectedClientId?: string;
  onClearPreselectedClient?: () => void;
  onAddClient: (c: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Client | null>;
  onOpenAdvanceModal: (sale: Sale) => void;
  onOpenAmortize: (pendingInstallment: Installment) => void;
  onOpenShareSignModal: (sale: Sale) => void;
  onOpenAuditModal: (sale: Sale) => void;
  onViewContract: (sale: Sale) => void;
  onDownloadContract: (sale: Sale) => void;
  onDeleteSale: (sale: Sale) => void;
  onPayInstallment: (inst: Installment) => void;
  onEditDueDate: (inst: Installment) => void;
  onViewReceipt: (inst: Installment) => void;
  onShareInstallmentWhatsApp: (sale: Sale, inst: Installment) => void;
  onShareSaleTableWhatsApp: (sale: Sale) => void;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

function getSaleModalityBadge(sale: Sale) {
  if (sale.saleType === 'pix') {
    return {
      label: 'Pix',
      className: 'bg-white/[0.05] text-zinc-200 border-white/[0.12]',
    };
  }
  if (sale.saleType === 'credit_card') {
    return {
      label: 'Crédito',
      className: 'bg-white/[0.05] text-zinc-200 border-white/[0.12]',
    };
  }
  return {
    label: 'Crediário',
    className: 'bg-white/[0.04] text-zinc-300 border-white/[0.08]',
  };
}

export function SalesView({
  sales,
  filteredSales,
  products,
  clients,
  installments,
  settings,
  searchTerm,
  setSearchTerm,
  filterStatus,
  setFilterStatus,
  showSaleForm,
  setShowSaleForm,
  saleToEdit,
  setSaleToEdit,
  saleFormSelectedProductId,
  setSaleFormSelectedProductId,
  saleFormCostPrice,
  setSaleFormCostPrice,
  saleFormSalePrice,
  setSaleFormSalePrice,
  isInterestOnlyForm,
  setIsInterestOnlyForm,
  interestRateForm,
  setInterestRateForm,
  expandedSaleId,
  setExpandedSaleId,
  todayTime,
  money,
  onQuickPayment,
  onQuickAdvance,
  onDownloadReportPDF,
  onRegisterSale,
  onUpdateSaleFull,
  onNavigateToNewClient: _onNavigateToNewClient,
  preselectedClientId,
  onClearPreselectedClient,
  onAddClient,
  onOpenAdvanceModal,
  onOpenAmortize,
  onOpenShareSignModal,
  onOpenAuditModal,
  onViewContract,
  onDownloadContract,
  onDeleteSale,
  onPayInstallment,
  onEditDueDate,
  onViewReceipt,
  onShareInstallmentWhatsApp,
  onShareSaleTableWhatsApp,
  onShowToast,
}: SalesViewProps) {
  const [saleFormImei, setSaleFormImei] = useState('');
  const [saleFormProductName, setSaleFormProductName] = useState('');
  const [saleFormColor, setSaleFormColor] = useState('');
  const [saleFormSeller, setSaleFormSeller] = useState('');
  const [saleFormWarranty, setSaleFormWarranty] = useState('90 dias');
  const [saleFormDate, setSaleFormDate] = useState(getLocalDateString());
  const [saleTypeForm, setSaleTypeForm] = useState<SaleType>('crediario');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [clientPickerFilter, setClientPickerFilter] = useState('');
  const [isClientSelectionScreenOpen, setIsClientSelectionScreenOpen] = useState(false);
  const [clientScreenTab, setClientScreenTab] = useState<'existing' | 'new'>('existing');

  // Dedicated new-client form state inside SalesView
  const [newClientName, setNewClientName] = useState('');
  const [newClientCpf, setNewClientCpf] = useState('');
  const [newClientRg, setNewClientRg] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newClientAddress, setNewClientAddress] = useState('');
  const [newClientNotes, setNewClientNotes] = useState('');
  const [newClientAttachments, setNewClientAttachments] = useState<
    Partial<Record<ClientAttachmentKey, string>>
  >({});
  const [uploadingNewClientSlot, setUploadingNewClientSlot] = useState<ClientAttachmentKey | null>(
    null
  );
  const [savingNewClient, setSavingNewClient] = useState(false);

  const handleUploadNewClientAttachment = async (slot: ClientAttachmentKey, file?: File) => {
    if (!file) return;
    setUploadingNewClientSlot(slot);
    try {
      const compressed = await compressDocumentImage(file);
      setNewClientAttachments((prev) => ({ ...prev, [slot]: compressed }));
      onShowToast('Documento anexado e otimizado!');
    } catch (err: any) {
      onShowToast(err?.message || 'Não foi possível processar a imagem.', 'error');
    } finally {
      setUploadingNewClientSlot(null);
    }
  };

  // Crediário controlled fields (preserved when toggling to dedicated client screen)
  const [crediarioDownPayment, setCrediarioDownPayment] = useState('0');
  const [crediarioInstallments, setCrediarioInstallments] = useState('12');
  const [crediarioFirstDueDate, setCrediarioFirstDueDate] = useState(getFutureLocalDateString(30));

  // Pix / À Vista state
  const [pixPaidAmount, setPixPaidAmount] = useState<string>('');
  const [pixPaymentConfirmed, setPixPaymentConfirmed] = useState<boolean>(false);

  // Cartão de Crédito state
  const [cardDevicePrice, setCardDevicePrice] = useState<string>('');
  const [cardDownPayment, setCardDownPayment] = useState<string>('0.00');
  const [cardDownPaymentMethod, setCardDownPaymentMethod] = useState<CardDownPaymentMethod>('Pix');
  const [cardInstallmentsCount, setCardInstallmentsCount] = useState<number>(1);
  const [cardInstallmentVal, setCardInstallmentVal] = useState<string>('');
  const [cardTotalVal, setCardTotalVal] = useState<string>('');
  const [isSubmittingSale, setIsSubmittingSale] = useState(false);
  const initFormKeyRef = useRef<string | null>(null);
  const [openMenu, setOpenMenu] = useState<{
    sale: Sale;
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const closeMenu = () => setOpenMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  const handleToggleSaleMenu = (e: MouseEvent<HTMLButtonElement>, sale: Sale) => {
    e.stopPropagation();
    if (openMenu && openMenu.sale.id === sale.id) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const right = Math.max(12, window.innerWidth - rect.right);
    const shouldOpenUp = rect.bottom + 260 > window.innerHeight;
    setOpenMenu(
      shouldOpenUp
        ? { sale, bottom: window.innerHeight - rect.top + 6, right }
        : { sale, top: rect.bottom + 6, right }
    );
  };

  useEffect(() => {
    if (!showSaleForm) {
      initFormKeyRef.current = null;
      setIsClientSelectionScreenOpen(false);
      return;
    }

    const currentKey = saleToEdit
      ? `edit:${saleToEdit.id}`
      : `new:${preselectedClientId || ''}:${saleFormSelectedProductId || ''}`;
    const alreadyInitializedSameMode =
      initFormKeyRef.current !== null &&
      ((saleToEdit && initFormKeyRef.current === `edit:${saleToEdit.id}`) ||
        (!saleToEdit && initFormKeyRef.current.startsWith('new:') && !preselectedClientId));

    if (alreadyInitializedSameMode) {
      return;
    }
    initFormKeyRef.current = currentKey;

    setClientPickerFilter('');
    setIsClientSelectionScreenOpen(false);
    setClientScreenTab('existing');
    setNewClientName('');
    setNewClientCpf('');
    setNewClientRg('');
    setNewClientPhone('');
    setNewClientEmail('');
    setNewClientAddress('');
    setNewClientNotes('');
    setNewClientAttachments({});

    const initFirstInst = saleToEdit
      ? installments.find(
          (i) => (i.saleId === saleToEdit.id || String(i.saleId).trim() === String(saleToEdit.id).trim()) && i.number === 1
        )
      : null;
    const initDefaultDue = initFirstInst?.dueDate
      ? getLocalDateString(initFirstInst.dueDate)
      : saleToEdit?.date
        ? getLocalDateString(saleToEdit.date)
        : getFutureLocalDateString(30);

    setSaleFormSeller(saleToEdit?.sellerName || getSystemSellerName(settings, saleToEdit));
    setCrediarioFirstDueDate(initDefaultDue);

    if (saleToEdit) {
      const linkedProd = products.find((p) => p.id === saleToEdit.productId);
      const linkedImei = linkedProd?.imei || '';
      setSaleFormImei(saleToEdit.productImei || linkedImei || '');
      setSaleFormProductName(saleToEdit.productName || linkedProd?.name || '');
      setSaleFormColor(saleToEdit.productColor || linkedProd?.color || '');
      setSaleFormWarranty(saleToEdit.warrantyText || '90 dias');
      setSaleFormDate(saleToEdit.date ? getLocalDateString(saleToEdit.date) : getLocalDateString());
      setCrediarioDownPayment(
        saleToEdit.downPayment !== undefined ? String(saleToEdit.downPayment) : '0'
      );
      setCrediarioInstallments(
        saleToEdit.installmentsCount !== undefined ? String(saleToEdit.installmentsCount) : '12'
      );

      const matchedClient =
        (saleToEdit.clientId && clients.find((c) => c.id === saleToEdit.clientId)) ||
        clients.find((c) => c.name.trim().toLowerCase() === (saleToEdit.client || '').trim().toLowerCase());
      setSelectedClientId(matchedClient?.id || '');

      const editType: SaleType = saleToEdit.saleType || 'crediario';
      setSaleTypeForm(editType);

      if (editType === 'pix') {
        setPixPaidAmount(String(saleToEdit.total || ''));
        setPixPaymentConfirmed(saleToEdit.paymentConfirmed ?? true);
      } else {
        setPixPaidAmount(String(saleToEdit.total || ''));
        setPixPaymentConfirmed(false);
      }

      if (editType === 'credit_card') {
        const n = Math.min(18, Math.max(1, Number(saleToEdit.cardInstallments || saleToEdit.installmentsCount) || 1));
        const base = Number(saleToEdit.deviceBasePrice || saleToEdit.total) || 0;
        const tot = Number(saleToEdit.cardTotalCharged || saleToEdit.total) || 0;
        const hasSplitDown =
          saleToEdit.cardFinancedAmount !== undefined ||
          (Number(saleToEdit.downPayment) > 0 && Number(saleToEdit.downPayment) < tot);
        const actualDown = hasSplitDown ? Math.max(0, Number(saleToEdit.downPayment) || 0) : 0;
        const financed =
          saleToEdit.cardFinancedAmount !== undefined
            ? Math.max(0, Number(saleToEdit.cardFinancedAmount))
            : Math.max(0, tot - actualDown);
        const pmt =
          saleToEdit.cardInstallmentValue !== undefined
            ? Number(saleToEdit.cardInstallmentValue)
            : financed > 0
              ? financed / n
              : 0;
        setCardInstallmentsCount(n);
        setCardDevicePrice(base > 0 ? String(base) : '');
        setCardDownPayment(actualDown > 0 ? actualDown.toFixed(2) : '0.00');
        setCardDownPaymentMethod(saleToEdit.cardDownPaymentMethod || 'Pix');
        setCardTotalVal(tot > 0 ? String(tot) : '');
        setCardInstallmentVal(Number.isFinite(pmt) ? pmt.toFixed(2) : '0.00');
      } else {
        const tot = Number(saleToEdit.total) || 0;
        setCardInstallmentsCount(1);
        setCardDevicePrice(tot > 0 ? String(tot) : '');
        setCardDownPayment('0.00');
        setCardDownPaymentMethod('Pix');
        setCardTotalVal(tot > 0 ? String(tot) : '');
        setCardInstallmentVal(tot > 0 ? tot.toFixed(2) : '');
      }
    } else {
      setSaleFormWarranty('90 dias');
      setSaleFormDate(getLocalDateString());
      setCrediarioDownPayment('0');
      setCrediarioInstallments('12');
      const resolvedPreId = preselectedClientId && clients.some((c) => c.id === preselectedClientId)
        ? preselectedClientId
        : '';
      setSelectedClientId(resolvedPreId);
      setSaleTypeForm('crediario');
      setPixPaymentConfirmed(false);
      setCardDownPayment('0.00');
      setCardDownPaymentMethod('Pix');

      if (saleFormSelectedProductId) {
        const prod = products.find((p) => p.id === saleFormSelectedProductId);
        setSaleFormImei(prod?.imei || '');
        setSaleFormProductName(prod?.name || '');
        setSaleFormColor(prod?.color || '');
        const basePrice = prod?.sale !== undefined ? Number(prod.sale) : 0;
        const priceStr = basePrice > 0 ? String(basePrice) : '';
        setPixPaidAmount(priceStr);
        setCardDevicePrice(priceStr);
        setCardTotalVal(priceStr);
        setCardInstallmentsCount(1);
        setCardInstallmentVal(basePrice > 0 ? basePrice.toFixed(2) : '');
      } else {
        setSaleFormImei('');
        setSaleFormProductName('');
        setSaleFormColor('');
        setPixPaidAmount('');
        setCardDevicePrice('');
        setCardTotalVal('');
        setCardInstallmentsCount(1);
        setCardInstallmentVal('');
      }
    }
  }, [showSaleForm, saleToEdit, saleFormSelectedProductId, preselectedClientId, products, clients, installments, settings]);

  const activeCount = sales.filter((s) => {
    const sInsts = installments.filter((i) => i.saleId === s.id);
    return !(sInsts.length > 0 && sInsts.every((i) => i.status === 'Pago'));
  }).length;

  const overdueCount = sales.filter((s) => {
    const sInsts = installments.filter((i) => i.saleId === s.id);
    if (sInsts.length > 0 && sInsts.every((i) => i.status === 'Pago')) return false;
    return sInsts
      .filter((i) => i.status === 'Pendente')
      .some((i) => parseDateToMidnight(i.dueDate).getTime() < todayTime.getTime());
  }).length;

  const dueTodayCount = sales.filter((s) => {
    const sInsts = installments.filter((i) => i.saleId === s.id);
    if (sInsts.length > 0 && sInsts.every((i) => i.status === 'Pago')) return false;
    return sInsts
      .filter((i) => i.status === 'Pendente')
      .some((i) => parseDateToMidnight(i.dueDate).getTime() === todayTime.getTime());
  }).length;

  if (showSaleForm) {
    const existingFirstInst = saleToEdit
      ? installments.find(
          (i) => (i.saleId === saleToEdit.id || String(i.saleId).trim() === String(saleToEdit.id).trim()) && i.number === 1
        )
      : null;
    const defaultFirstDue = existingFirstInst?.dueDate
      ? getLocalDateString(existingFirstInst.dueDate)
      : saleToEdit?.date
        ? getLocalDateString(saleToEdit.date)
        : getFutureLocalDateString(30);
    const currentSeller = saleToEdit?.sellerName || getSystemSellerName(settings, saleToEdit);

    const selectedClientRecord = clients.find((c) => c.id === selectedClientId) || null;
    const filteredClientsForSelect = clients.filter((c) => {
      if (!clientPickerFilter.trim()) return true;
      const q = clientPickerFilter.trim().toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.cpf || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
      );
    });

    const parseCardNum = (raw: string) => {
      const n = parseFloat((raw || '').replace(',', '.'));
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    const cardDeviceNum = parseCardNum(cardDevicePrice);
    const cardDownNum = parseCardNum(cardDownPayment);
    const cardRemainingBalance = Math.max(0, Number((cardDeviceNum - cardDownNum).toFixed(2)));
    const cardInstValNum = parseCardNum(cardInstallmentVal);

    const handleCardDevicePriceChange = (val: string) => {
      setCardDevicePrice(val);
      const num = parseFloat(val.replace(',', '.'));
      if (Number.isFinite(num) && num >= 0) {
        const remaining = Math.max(0, num - cardDownNum);
        setCardInstallmentVal((remaining / cardInstallmentsCount).toFixed(2));
        setCardTotalVal((cardDownNum + remaining).toFixed(2));
      } else if (val === '') {
        setCardTotalVal('');
        setCardInstallmentVal('');
      }
    };

    const handleCardDownPaymentChange = (val: string) => {
      setCardDownPayment(val);
      const down = parseCardNum(val);
      if (cardDevicePrice.trim() !== '') {
        const remaining = Math.max(0, cardDeviceNum - down);
        setCardInstallmentVal((remaining / cardInstallmentsCount).toFixed(2));
        setCardTotalVal((down + remaining).toFixed(2));
      } else if (down > 0) {
        setCardInstallmentVal('0.00');
        setCardTotalVal(down.toFixed(2));
      }
    };

    const handleCardInstallmentsChange = (n: number) => {
      const clamped = Math.min(18, Math.max(1, n));
      setCardInstallmentsCount(clamped);
      if (cardDevicePrice.trim() !== '') {
        const remaining = Math.max(0, cardDeviceNum - cardDownNum);
        setCardInstallmentVal((remaining / clamped).toFixed(2));
        setCardTotalVal((cardDownNum + remaining).toFixed(2));
      } else {
        const tot = parseCardNum(cardTotalVal);
        const financed = Math.max(0, tot - cardDownNum);
        if (tot > 0) {
          setCardInstallmentVal((financed / clamped).toFixed(2));
        }
      }
    };

    const handleCardInstallmentValChange = (val: string) => {
      setCardInstallmentVal(val);
      const pmt = parseFloat(val.replace(',', '.'));
      if (Number.isFinite(pmt) && pmt >= 0) {
        setCardTotalVal((cardDownNum + pmt * cardInstallmentsCount).toFixed(2));
      }
    };

    const handleCardTotalValChange = (val: string) => {
      setCardTotalVal(val);
      const tot = parseFloat(val.replace(',', '.'));
      if (Number.isFinite(tot) && tot >= 0) {
        const financed = Math.max(0, tot - cardDownNum);
        setCardInstallmentVal((financed / cardInstallmentsCount).toFixed(2));
      }
    };

    const handleSaveNewClientInSale = async (e: FormEvent) => {
      e.preventDefault();
      const cleanName = newClientName.trim();
      if (!cleanName) {
        onShowToast('Informe o nome completo do cliente.', 'error');
        return;
      }

      const duplicate = clients.find(
        (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (duplicate) {
        onShowToast(
          `Já existe um cliente cadastrado como "${duplicate.name}". Selecione-o na aba Cliente cadastrado.`,
          'error'
        );
        return;
      }

      setSavingNewClient(true);
      try {
        const created = await onAddClient({
          name: cleanName,
          cpf: newClientCpf.trim() || undefined,
          rg: newClientRg.trim() || undefined,
          phone: newClientPhone.trim(),
          email: newClientEmail.trim() || undefined,
          address: newClientAddress.trim() || undefined,
          notes: newClientNotes.trim() || undefined,
          documentFront: newClientAttachments.documentFront || undefined,
          documentBack: newClientAttachments.documentBack || undefined,
          deliveryProof: newClientAttachments.deliveryProof || undefined,
        });
        if (created) {
          setSelectedClientId(created.id);
          setNewClientName('');
          setNewClientCpf('');
          setNewClientRg('');
          setNewClientPhone('');
          setNewClientEmail('');
          setNewClientAddress('');
          setNewClientNotes('');
          setNewClientAttachments({});
          setClientPickerFilter('');
          setIsClientSelectionScreenOpen(false);
          onShowToast('Cliente cadastrado e vinculado à venda!');
        } else {
          onShowToast('Não foi possível cadastrar o cliente.', 'error');
        }
      } finally {
        setSavingNewClient(false);
      }
    };

    if (isClientSelectionScreenOpen) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-5 sm:p-8 bg-[#121215] border border-white/[0.08] rounded-2xl max-w-4xl mx-auto w-full"
        >
          {/* Cabeçalho com botão Voltar */}
          <div className="flex items-center justify-between gap-3 pb-5 mb-5 border-b border-white/[0.08]">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                disabled={savingNewClient}
                onClick={() => setIsClientSelectionScreenOpen(false)}
                className="h-9 px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft size={14} />
                <span>Voltar</span>
              </button>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                  Selecionar Cliente
                </h2>
                <p className="text-xs text-zinc-400 truncate">
                  Escolha um cliente cadastrado ou cadastre um novo para esta venda
                </p>
              </div>
            </div>
          </div>

          {/* Duas opções claras logo no início */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#09090B] border border-white/[0.08] mb-5">
            <button
              type="button"
              disabled={savingNewClient}
              onClick={() => setClientScreenTab('existing')}
              className={`h-10 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                clientScreenTab === 'existing'
                  ? 'bg-white text-[#09090B]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <User size={14} />
              <span>Cliente cadastrado</span>
            </button>
            <button
              type="button"
              disabled={savingNewClient}
              onClick={() => setClientScreenTab('new')}
              className={`h-10 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                clientScreenTab === 'new'
                  ? 'bg-white text-[#09090B]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <UserPlus size={14} />
              <span>Cadastrar novo cliente</span>
            </button>
          </div>

          {clientScreenTab === 'existing' ? (
            <div className="flex flex-col gap-3.5">
              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
                />
                <input
                  type="search"
                  value={clientPickerFilter}
                  onChange={(e) => setClientPickerFilter(e.target.value)}
                  placeholder="Buscar por Nome ou CPF..."
                  className="fintech-input w-full pl-10 pr-4 text-xs sm:text-sm"
                />
              </div>

              {clients.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#000000]/70 border border-dashed border-[#23272F] text-center flex flex-col items-center gap-3">
                  <User size={30} className="text-zinc-600" />
                  <p className="text-xs text-zinc-400 max-w-sm">
                    Ainda não há clientes cadastrados no sistema.
                  </p>
                  <button
                    type="button"
                    onClick={() => setClientScreenTab('new')}
                    className="h-10 px-4 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <UserPlus size={14} />
                    <span>Cadastrar novo cliente</span>
                  </button>
                </div>
              ) : filteredClientsForSelect.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#000000]/70 border border-[#23272F] text-center flex flex-col items-center gap-3">
                  <p className="text-xs text-zinc-400">
                    Nenhum cliente encontrado para &ldquo;{clientPickerFilter}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setNewClientName(clientPickerFilter.trim());
                      setClientScreenTab('new');
                    }}
                    className="h-9 px-4 rounded-xl bg-white/[0.08] hover:bg-white hover:text-[#000000] border border-[#23272F] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <UserPlus size={13} />
                    <span>Cadastrar como novo cliente</span>
                  </button>
                </div>
              ) : (
                <div className="max-h-[55dvh] overflow-y-auto overscroll-contain custom-scrollbar rounded-2xl border border-[#23272F] bg-[#000000]/80 divide-y divide-[#23272F]">
                  {filteredClientsForSelect.map((c) => {
                    const isChosen = c.id === selectedClientId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClientId(c.id);
                          setClientPickerFilter('');
                          setIsClientSelectionScreenOpen(false);
                        }}
                        className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isChosen ? 'bg-white/[0.1] text-white' : 'hover:bg-white/[0.04] text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                              isChosen
                                ? 'bg-white text-[#000000]'
                                : 'bg-white/[0.06] border border-[#23272F] text-[#E5E7EB]'
                            }`}
                          >
                            {c.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <strong className="text-xs sm:text-sm font-semibold text-white block truncate">
                              {c.name}
                            </strong>
                            <span className="text-[11px] text-zinc-400 block truncate mt-0.5">
                              {[c.cpf ? `CPF ${c.cpf}` : null, c.phone || null]
                                .filter(Boolean)
                                .join(' • ') || 'Cliente cadastrado'}
                            </span>
                          </div>
                        </div>
                        {isChosen && (
                          <span className="w-6 h-6 rounded-full bg-white text-[#000000] grid place-items-center shrink-0">
                            <Check size={13} strokeWidth={2.8} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveNewClientInSale} className="space-y-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-300">Nome Completo *</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  placeholder="Ex: João da Silva"
                  className="fintech-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">CPF / Documento</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={newClientCpf}
                    onChange={(e) => setNewClientCpf(e.target.value)}
                    placeholder="000.000.000-00"
                    className="fintech-input"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">RG</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={newClientRg}
                    onChange={(e) => setNewClientRg(e.target.value)}
                    placeholder="Ex: 00.000.000-0 (Opcional)"
                    className="fintech-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">WhatsApp / Telefone</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={newClientPhone}
                    onChange={(e) => setNewClientPhone(e.target.value)}
                    placeholder="(00) 00000-0000"
                    className="fintech-input"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">E-mail</label>
                  <input
                    type="email"
                    maxLength={320}
                    value={newClientEmail}
                    onChange={(e) => setNewClientEmail(e.target.value)}
                    placeholder="cliente@email.com (Opcional)"
                    className="fintech-input"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-300">Endereço Completo</label>
                <input
                  type="text"
                  maxLength={400}
                  value={newClientAddress}
                  onChange={(e) => setNewClientAddress(e.target.value)}
                  placeholder="Ex: Av. Paulista, 1000, Apto 12 - São Paulo / SP"
                  className="fintech-input"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-300">Observações (Opcional)</label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={newClientNotes}
                  onChange={(e) => setNewClientNotes(e.target.value)}
                  placeholder="Referências, preferências ou observações do cadastro..."
                  className="fintech-input min-h-[72px] py-2.5 resize-none"
                />
              </div>

              {/* Comprovação e Documentos (Anexo I do Contrato) */}
              <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.08]">
                <span className="text-xs font-semibold text-white">
                  Comprovação e Documentos (Anexo I do Contrato)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {CLIENT_ATTACHMENT_SLOTS.map((slot) => {
                    const imgSrc = newClientAttachments[slot.key];
                    const isSlotLoading = uploadingNewClientSlot === slot.key;

                    return (
                      <div
                        key={slot.key}
                        className="rounded-xl bg-[#09090B] border border-white/[0.10] p-2.5 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold text-zinc-200 truncate">
                            {slot.shortLabel}
                          </span>
                          {imgSrc && <FileCheck2 size={12} className="text-white shrink-0" />}
                        </div>

                        {imgSrc ? (
                          <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-black border border-white/[0.10]">
                            <img
                              src={imgSrc}
                              alt={slot.label}
                              className="w-full h-full object-contain"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setNewClientAttachments((prev) => ({
                                  ...prev,
                                  [slot.key]: undefined,
                                }))
                              }
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-black/80 hover:bg-red-600 text-white grid place-items-center cursor-pointer"
                              title={`Remover ${slot.label}`}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        ) : (
                          <label className="aspect-[4/3] w-full rounded-lg border border-dashed border-white/[0.16] bg-white/[0.02] hover:bg-white/[0.05] flex flex-col items-center justify-center gap-1 p-2 text-center cursor-pointer transition-colors">
                            <Upload size={14} className="text-zinc-300" />
                            <span className="text-[10px] font-medium text-zinc-300 leading-tight">
                              {isSlotLoading ? 'Otimizando...' : slot.label}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isSlotLoading || savingNewClient}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                void handleUploadNewClientAttachment(slot.key, f);
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  disabled={savingNewClient || uploadingNewClientSlot !== null}
                  onClick={() => setIsClientSelectionScreenOpen(false)}
                  className="h-11 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-[#23272F] text-zinc-300 font-semibold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingNewClient || uploadingNewClientSlot !== null}
                  className="h-11 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] hover:brightness-95 text-[#000000] font-bold text-xs shadow-[0_4px_16px_rgba(255,255,255,0.14)] cursor-pointer disabled:opacity-50"
                >
                  {savingNewClient ? 'Salvando...' : 'Cadastrar e Selecionar'}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      );
    }

    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="p-5 sm:p-8 glass-card max-w-4xl mx-auto w-full border-[#23272F]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 mb-6 border-b border-white/[0.08]">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              {saleToEdit
                ? saleTypeForm === 'crediario'
                  ? 'Editar Contrato e Venda'
                  : 'Editar Venda e Recibo'
                : 'Nova Operação Comercial'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Selecione o cliente cadastrado na aba Clientes, o aparelho e o tipo de venda
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowSaleForm(false);
              setSaleToEdit(null);
              onClearPreselectedClient?.();
            }}
            className="h-9 px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-zinc-300 self-start sm:self-auto cursor-pointer"
          >
            Voltar à Lista
          </button>
        </div>

        {saleToEdit && Boolean(saleToEdit.isSigned || saleToEdit.signature?.signed) && (
          <div className="mb-5 p-3.5 rounded-xl bg-white/[0.04] border border-[#23272F] flex items-start gap-2.5 text-xs text-zinc-300">
            <ShieldCheck size={16} className="text-[#E5E7EB] shrink-0 mt-0.5" />
            <span>
              Este contrato já possui assinatura digital. As alterações salvas (como modelo/GB, IMEI, RG ou endereço) serão atualizadas imediatamente no contrato, no PDF e no link público.
            </span>
          </div>
        )}

        <form
          key={saleToEdit ? `edit-${saleToEdit.id}` : 'new-sale'}
          className="flex flex-col gap-5"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.target as any;

            const resolvedProductId = (
              f.productId?.value ||
              saleFormSelectedProductId ||
              (saleToEdit ? saleToEdit.productId : '') ||
              ''
            ).trim();
            if (!saleToEdit && !resolvedProductId) {
              onShowToast('Por favor, selecione um produto para cadastrar a venda.', 'error');
              return;
            }

            const clientName = (selectedClientRecord?.name || saleToEdit?.client || '').trim();
            if (!clientName) {
              onShowToast('Selecione um cliente cadastrado antes de finalizar a venda.', 'error');
              return;
            }

            const selectedProd = products.find(
              (p) => p.id === resolvedProductId || String(p.id).trim() === resolvedProductId
            );

            const parsedCostFromForm =
              f.costPrice?.value !== undefined && f.costPrice?.value !== '' && !isNaN(Number(f.costPrice?.value))
                ? Math.max(0, Number(f.costPrice.value))
                : saleFormCostPrice !== '' && !isNaN(Number(saleFormCostPrice))
                  ? Math.max(0, Number(saleFormCostPrice))
                  : saleToEdit?.costPrice !== undefined
                    ? Math.max(0, saleToEdit.costPrice)
                    : selectedProd?.cost !== undefined
                      ? Math.max(0, Number(selectedProd.cost) || 0)
                      : 0;

            let saleData: any = {
              productId: resolvedProductId,
              productName: (f.productName?.value !== undefined ? f.productName.value : saleFormProductName)
                .trim()
                .slice(0, 200),
              productColor: (f.productColor?.value !== undefined ? f.productColor.value : saleFormColor)
                .trim()
                .slice(0, 80),
              sellerName: saleFormSeller.trim() || currentSeller,
              saleType: saleTypeForm,
              clientId: selectedClientRecord?.id.startsWith('legacy::')
                ? undefined
                : selectedClientRecord?.id || saleToEdit?.clientId,
              client: clientName,
              clientPhone: (selectedClientRecord?.phone ?? saleToEdit?.clientPhone ?? '').trim(),
              clientCpf: (selectedClientRecord?.cpf ?? saleToEdit?.clientCpf ?? '').trim(),
              clientRg: (selectedClientRecord?.rg ?? saleToEdit?.clientRg ?? '').trim(),
              clientAddress: (selectedClientRecord?.address ?? saleToEdit?.clientAddress ?? '').trim(),
              saleDate: saleFormDate || getLocalDateString(),
              costPrice: parsedCostFromForm,
              productImei: (f.productImei?.value !== undefined ? f.productImei.value : saleFormImei).trim().slice(0, 64),
              warrantyText: saleFormWarranty.trim().slice(0, 200) || '90 dias',
              percentageAdjustment: 0,
            };

            if (saleTypeForm === 'pix') {
              const paidNum = parseFloat((pixPaidAmount || '0').replace(',', '.'));
              if (!Number.isFinite(paidNum) || paidNum <= 0) {
                onShowToast('Informe um Valor Pago válido para a venda no Pix / À Vista.', 'error');
                return;
              }
              if (!pixPaymentConfirmed) {
                onShowToast('Marque a confirmação do pagamento à vista antes de concluir.', 'error');
                return;
              }
              saleData = {
                ...saleData,
                manualSalePrice: Number(paidNum.toFixed(2)),
                downPayment: Number(paidNum.toFixed(2)),
                installments: 1,
                firstDueDate: saleFormDate || getLocalDateString(),
                isInterestOnly: false,
                interestRate: 0,
                paymentConfirmed: true,
              };
            } else if (saleTypeForm === 'credit_card') {
              const baseNum = parseFloat((cardDevicePrice || '0').replace(',', '.'));
              const downNum = parseCardNum(cardDownPayment);
              const totalChargedNum = parseFloat((cardTotalVal || cardDevicePrice || '0').replace(',', '.'));
              const instValNum = parseFloat((cardInstallmentVal || '0').replace(',', '.'));

              if (!Number.isFinite(baseNum) || baseNum <= 0) {
                onShowToast('Informe um Valor do Aparelho válido.', 'error');
                return;
              }
              if (!Number.isFinite(totalChargedNum) || totalChargedNum <= 0) {
                onShowToast('Informe o Valor Total Cobrado.', 'error');
                return;
              }
              const cardFinancedAmount = Number(Math.max(0, totalChargedNum - downNum).toFixed(2));
              const computedInstVal =
                Number.isFinite(instValNum) && instValNum >= 0
                  ? Number(instValNum.toFixed(2))
                  : Number((cardFinancedAmount / cardInstallmentsCount).toFixed(2));

              saleData = {
                ...saleData,
                manualSalePrice: Number(totalChargedNum.toFixed(2)),
                downPayment: Number(downNum.toFixed(2)),
                cardDownPaymentMethod: downNum > 0 ? cardDownPaymentMethod : undefined,
                cardFinancedAmount,
                installments: cardInstallmentsCount,
                firstDueDate: saleFormDate || getLocalDateString(),
                isInterestOnly: false,
                interestRate: 0,
                deviceBasePrice: Number(baseNum.toFixed(2)),
                cardInstallments: cardInstallmentsCount,
                cardInstallmentValue: computedInstVal,
                cardTotalCharged: Number(totalChargedNum.toFixed(2)),
              };
            } else {
              const parsedTotal =
                f.manualSalePrice?.value !== '' && !isNaN(Number(f.manualSalePrice?.value))
                  ? Number(f.manualSalePrice.value)
                  : saleToEdit?.total || selectedProd?.sale || 0;

              if (parsedTotal <= 0) {
                onShowToast('Por favor, informe um Preço Final válido para a venda.', 'error');
                return;
              }

              const parsedDown =
                crediarioDownPayment !== '' && !isNaN(Number(crediarioDownPayment))
                  ? Number(crediarioDownPayment)
                  : saleToEdit?.downPayment || 0;
              const parsedInst =
                crediarioInstallments !== '' && !isNaN(Number(crediarioInstallments))
                  ? Math.max(1, Number(crediarioInstallments))
                  : saleToEdit?.installmentsCount || 12;
              const parsedInterestRate =
                isInterestOnlyForm && f.interestRate?.value !== '' && !isNaN(Number(f.interestRate?.value))
                  ? Number(f.interestRate.value)
                  : isInterestOnlyForm
                    ? Number(interestRateForm) || 0
                    : 0;

              saleData = {
                ...saleData,
                manualSalePrice: parsedTotal,
                downPayment: parsedDown,
                installments: parsedInst,
                firstDueDate: crediarioFirstDueDate || defaultFirstDue,
                isInterestOnly: isInterestOnlyForm,
                interestRate: parsedInterestRate,
              };
            }

            setIsSubmittingSale(true);
            try {
              if (saleToEdit) {
                const ok = await onUpdateSaleFull(saleToEdit.id, saleData, saleToEdit);
                if (ok) {
                  onShowToast(
                    saleTypeForm === 'crediario'
                      ? 'Contrato e venda atualizados com sucesso!'
                      : 'Venda e recibo atualizados com sucesso!'
                  );
                  setShowSaleForm(false);
                  setSaleToEdit(null);
                } else {
                  onShowToast('Erro ao atualizar registro.', 'error');
                }
              } else {
                const createdSale = await onRegisterSale(saleData);
                if (createdSale) {
                  onShowToast(
                    saleTypeForm === 'crediario'
                      ? 'Venda finalizada! Contrato dinâmico em 2 páginas gerado.'
                      : 'Venda registrada! Recibo de Venda gerado.'
                  );
                  setShowSaleForm(false);
                  setSaleToEdit(null);
                  onViewContract(createdSale);
                } else {
                  onShowToast('Erro ao cadastrar venda. Verifique os dados informados.', 'error');
                }
              }
            } catch (err: any) {
              console.error('Erro ao salvar venda:', err);
              onShowToast('Erro ao salvar venda: ' + (err?.message || 'Tente novamente'), 'error');
            } finally {
              setIsSubmittingSale(false);
            }
          }}
        >
          {/* 1. Botão único "Adicionar cliente" ou Cartão compacto do cliente escolhido */}
          {!selectedClientRecord && !saleToEdit ? (
            <button
              type="button"
              onClick={() => {
                setClientPickerFilter('');
                setClientScreenTab('existing');
                setIsClientSelectionScreenOpen(true);
              }}
              className="w-full h-12 px-4 rounded-xl bg-[#000000]/80 hover:bg-white/[0.06] border border-[#23272F] hover:border-white/30 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <UserPlus size={16} className="text-[#E5E7EB]" />
              <span>Adicionar cliente</span>
            </button>
          ) : (
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#000000]/75 border border-[#23272F] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white/[0.08] border border-white/[0.14] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {(selectedClientRecord?.name || saleToEdit?.client || 'C').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <strong className="text-xs sm:text-sm font-bold text-white block truncate">
                    {selectedClientRecord?.name || saleToEdit?.client}
                  </strong>
                  <span className="text-[11px] text-zinc-400 block truncate mt-0.5">
                    {[
                      (selectedClientRecord?.cpf || saleToEdit?.clientCpf)
                        ? `CPF ${selectedClientRecord?.cpf || saleToEdit?.clientCpf}`
                        : null,
                      selectedClientRecord?.phone || saleToEdit?.clientPhone || null,
                    ]
                      .filter(Boolean)
                      .join(' • ') || 'Cliente selecionado'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setClientPickerFilter('');
                  setClientScreenTab('existing');
                  setIsClientSelectionScreenOpen(true);
                }}
                className="h-9 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white hover:text-[#000000] border border-[#23272F] text-white text-xs font-semibold shrink-0 transition-colors cursor-pointer"
              >
                Trocar
              </button>
            </div>
          )}

          {/* 2. Produto / Aparelho, Vendedor, Garantia & Data */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-400">Produto / Ativo</label>
              <select
                name="productId"
                required={!saleToEdit}
                value={saleFormSelectedProductId || saleToEdit?.productId || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setSaleFormSelectedProductId(val);
                  const prod = products.find((p) => p.id === val || String(p.id).trim() === val);
                  if (prod) {
                    setSaleFormSalePrice(prod.sale);
                    if (prod.cost !== undefined) setSaleFormCostPrice(prod.cost);
                    setSaleFormImei(prod.imei || '');
                    setSaleFormProductName(prod.name || '');
                    setSaleFormColor(prod.color || '');
                    const priceStr = prod.sale ? String(prod.sale) : '';
                    const remaining = Math.max(0, (prod.sale || 0) - cardDownNum);
                    setPixPaidAmount(priceStr);
                    setCardDevicePrice(priceStr);
                    setCardTotalVal(prod.sale ? (cardDownNum + remaining).toFixed(2) : '');
                    setCardInstallmentVal(
                      prod.sale ? (remaining / cardInstallmentsCount).toFixed(2) : ''
                    );
                  } else {
                    setSaleFormImei('');
                    setSaleFormProductName(saleToEdit?.productName || '');
                    setSaleFormColor(saleToEdit?.productColor || '');
                  }
                }}
                className="fintech-select"
              >
                <option value="">
                  {saleToEdit ? `${saleToEdit.productName || 'Ativo Atual'} (Manter)` : 'Selecione um ativo...'}
                </option>
                {saleToEdit && saleToEdit.productId && !products.some((p) => p.id === saleToEdit.productId) && (
                  <option value={saleToEdit.productId}>{saleToEdit.productName}</option>
                )}
                {products
                  .filter((p) => {
                    const isAvailable =
                      (p.quantity !== undefined ? p.quantity > 0 : p.status === 'Disponivel') &&
                      p.status !== 'Vendido';
                    return isAvailable || p.id === saleToEdit?.productId;
                  })
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.color ? ` • ${p.color}` : ''}
                      {p.imei ? ` • IMEI ${p.imei}` : ''} ({money(p.sale)})
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-[#E5E7EB]">Vendedor</label>
              <input
                name="sellerName"
                required
                value={saleFormSeller}
                onChange={(e) => setSaleFormSeller(e.target.value)}
                placeholder="Nome do operador / vendedor"
                className="fintech-input text-white font-semibold"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-[#E5E7EB]">
                Modelo / Capacidade
              </label>
              <input
                name="productName"
                type="text"
                maxLength={200}
                value={saleFormProductName}
                onChange={(e) => setSaleFormProductName(e.target.value)}
                placeholder="Ex: iPhone 15 Pro Max 256GB"
                className="fintech-input text-white font-medium"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-400">Cor do Aparelho</label>
                <input
                  name="productColor"
                  type="text"
                  maxLength={80}
                  value={saleFormColor}
                  onChange={(e) => setSaleFormColor(e.target.value)}
                  placeholder="Ex: Titânio Natural"
                  className="fintech-input text-white"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-zinc-400">IMEI / Nº de Série</label>
                  <span className="text-[11px] text-zinc-500 hidden sm:inline">Auto do estoque</span>
                </div>
                <input
                  name="productImei"
                  type="text"
                  maxLength={64}
                  value={saleFormImei}
                  onChange={(e) => setSaleFormImei(e.target.value)}
                  placeholder="Ex: 356789012345678"
                  className="fintech-input font-mono tracking-wide tabular-figure"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-400">Garantia</label>
              <input
                type="text"
                maxLength={120}
                value={saleFormWarranty}
                onChange={(e) => setSaleFormWarranty(e.target.value)}
                placeholder="Ex: 90 dias, 6 meses, 1 ano"
                className="fintech-input"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-400">Data da Venda</label>
              <input
                type="date"
                required
                value={saleFormDate}
                onChange={(e) => setSaleFormDate(e.target.value)}
                className="fintech-input tabular-figure"
              />
            </div>
          </div>

          {/* 3. Seletor de Tipo de Venda (3 Modalidades) */}
          <div className="flex flex-col gap-2.5">
            <label className="text-xs font-bold uppercase tracking-wider text-[#E5E7EB]">
              Tipo de Venda
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  id: 'pix' as SaleType,
                  title: 'Pix / À Vista',
                  desc: 'Pagamento integral e Recibo',
                  icon: QrCode,
                },
                {
                  id: 'credit_card' as SaleType,
                  title: 'Cartão de Crédito',
                  desc: '1x a 18x e Recibo de Venda',
                  icon: CreditCard,
                },
                {
                  id: 'crediario' as SaleType,
                  title: 'Crediário da Loja',
                  desc: 'Parcelas e Contrato com cláusulas',
                  icon: Receipt,
                },
              ].map((opt) => {
                const active = saleTypeForm === opt.id;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSaleTypeForm(opt.id)}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      active
                        ? 'bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] border-white shadow-[0_4px_16px_rgba(255,255,255,0.14)]'
                        : 'bg-[#000000]/70 text-zinc-200 border-[#23272F] hover:border-white/30'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        active ? 'bg-black/10 text-[#000000]' : 'bg-white/[0.06] text-[#E5E7EB]'
                      }`}
                    >
                      <Icon size={17} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold block">{opt.title}</span>
                      <span className={`text-[11px] block mt-0.5 ${active ? 'text-black/70' : 'text-zinc-400'}`}>
                        {opt.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4A. Fluxo Pix / À Vista (somente valor pago + confirmação à vista) */}
          {saleTypeForm === 'pix' && (
            <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.02] border border-[#23272F] flex flex-col gap-4">
              <div className="flex flex-col gap-1.5 max-w-sm">
                <label className="text-xs font-medium text-[#E5E7EB]">Valor Pago (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={pixPaidAmount}
                  onChange={(e) => setPixPaidAmount(e.target.value)}
                  placeholder="0,00"
                  className="fintech-input border-white/[0.25] text-white font-bold tabular-figure"
                />
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#000000]/70 border border-[#23272F] cursor-pointer select-none hover:border-white/25 transition-colors">
                <input
                  type="checkbox"
                  checked={pixPaymentConfirmed}
                  onChange={(e) => setPixPaymentConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-white rounded cursor-pointer"
                />
                <div className="text-xs">
                  <span className="font-semibold text-white block">
                    Confirmação do pagamento à vista
                  </span>
                  <span className="text-zinc-400 block mt-0.5">
                    Confirmo que o valor integral via Pix / À Vista foi recebido e conciliado para emissão do Recibo de Venda.
                  </span>
                </div>
              </label>
            </div>
          )}

          {/* 4B. Fluxo Cartão de Crédito */}
          {saleTypeForm === 'credit_card' && (
            <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.02] border border-[#23272F] flex flex-col gap-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Valor do Aparelho (R$) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={cardDevicePrice}
                      onChange={(e) => handleCardDevicePriceChange(e.target.value)}
                      placeholder="0,00"
                      className="fintech-input tabular-figure"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Entrada (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={cardDownPayment}
                      onFocus={(e) => {
                        if (parseCardNum(cardDownPayment) === 0) {
                          e.currentTarget.select();
                        }
                      }}
                      onChange={(e) => handleCardDownPaymentChange(e.target.value)}
                      placeholder="0,00"
                      className="fintech-input tabular-figure"
                    />
                  </div>

                  {cardDownNum > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-zinc-300">Meio da Entrada</label>
                      <select
                        value={cardDownPaymentMethod}
                        onChange={(e) => setCardDownPaymentMethod(e.target.value as CardDownPaymentMethod)}
                        className="fintech-select"
                      >
                        <option value="Pix">Pix</option>
                        <option value="Dinheiro">Dinheiro</option>
                        <option value="Outro">Outro</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Número de Parcelas *</label>
                    <select
                      value={cardInstallmentsCount}
                      onChange={(e) => handleCardInstallmentsChange(Number(e.target.value))}
                      className="fintech-select tabular-figure"
                    >
                      {Array.from({ length: 18 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}x {n === 1 ? '(À vista no crédito)' : 'parcelas'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Valor da Parcela (R$) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={cardInstallmentVal}
                      onChange={(e) => handleCardInstallmentValChange(e.target.value)}
                      placeholder="0,00"
                      className="fintech-input tabular-figure"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-[#E5E7EB]">Valor Total Cobrado (R$) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={cardTotalVal}
                      onChange={(e) => handleCardTotalValChange(e.target.value)}
                      placeholder="0,00"
                      className="fintech-input border-white/[0.25] text-white font-bold tabular-figure"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-zinc-400">
                  <span>Valor Restante no Cartão:</span>
                  <strong className="text-white font-semibold tabular-figure">
                    {money(cardRemainingBalance)}
                  </strong>
                </div>
                {cardDownNum > 0 && (
                  <span className="text-[11px] text-zinc-400 tabular-figure">
                    Entrada ({cardDownPaymentMethod}): {money(cardDownNum)} • Cartão: {cardInstallmentsCount}x de{' '}
                    {money(cardInstValNum)}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* 4C. Fluxo Crediário da Loja (mantém 100% do fluxo atual) */}
          {saleTypeForm === 'crediario' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-400">Custo (R$)</label>
                  <input
                    name="costPrice"
                    type="number"
                    step="0.01"
                    value={saleFormCostPrice}
                    onChange={(e) => setSaleFormCostPrice(e.target.value)}
                    placeholder="0,00"
                    className="fintech-input tabular-figure"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-[#E5E7EB]">Preço Final (R$)</label>
                  <input
                    name="manualSalePrice"
                    type="number"
                    step="0.01"
                    required
                    value={saleFormSalePrice}
                    onChange={(e) => setSaleFormSalePrice(e.target.value)}
                    placeholder="0,00"
                    className="fintech-input border-white/[0.25] text-white font-bold tabular-figure"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-400">Entrada (R$)</label>
                  <input
                    name="downPayment"
                    type="number"
                    step="0.01"
                    value={crediarioDownPayment}
                    onChange={(e) => setCrediarioDownPayment(e.target.value)}
                    className="fintech-input tabular-figure"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-400">Parcelas</label>
                  <input
                    name="installments"
                    type="number"
                    min="1"
                    value={crediarioInstallments}
                    onChange={(e) => setCrediarioInstallments(e.target.value)}
                    className="fintech-input tabular-figure"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-400">1º Vencimento</label>
                  <input
                    name="firstDueDate"
                    type="date"
                    required
                    value={crediarioFirstDueDate}
                    onChange={(e) => setCrediarioFirstDueDate(e.target.value)}
                    className="fintech-input tabular-figure"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.07]">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-400">Modalidade de Recebimento</label>
                  <input name="percentage" className="hidden" />
                  <select
                    value={isInterestOnlyForm ? 'interest_only' : 'standard'}
                    onChange={(e) => setIsInterestOnlyForm(e.target.value === 'interest_only')}
                    className="fintech-select"
                  >
                    <option value="standard">Venda Padrão (Amortização fixa nas parcelas)</option>
                    <option value="interest_only">Venda por Juros (Cobrança mensal somente dos juros)</option>
                  </select>
                </div>

                {isInterestOnlyForm && (
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-white/[0.06]">
                    <label className="text-xs font-medium text-[#E5E7EB]">Taxa de Juros Mensal (%)</label>
                    <input
                      name="interestRate"
                      type="number"
                      step="0.01"
                      required
                      value={interestRateForm}
                      onChange={(e) => setInterestRateForm(e.target.value)}
                      placeholder="5.00"
                      className="fintech-input border-white/[0.2] text-white font-bold tabular-figure max-w-xs"
                    />
                    <span className="text-xs text-zinc-400">
                      As parcelas serão equivalentes aos juros mensais sobre o saldo, mantendo o principal ativo para amortização.
                    </span>
                  </div>
                )}
              </div>

              {/* Resumo Dinâmico da Operação & Contrato (Páginas 1 e 2) */}
              {(() => {
                const dynTotal = Math.max(0, Number(saleFormSalePrice) || 0);
                const dynDown = Math.max(0, Number(crediarioDownPayment) || 0);
                const dynBalance = Math.max(0, Number((dynTotal - dynDown).toFixed(2)));
                const dynInstCount = Math.max(1, parseInt(crediarioInstallments || '1', 10) || 1);
                const dynRate = isInterestOnlyForm ? Math.max(0, Number(interestRateForm) || 0) : 0;
                const dynInstVal = isInterestOnlyForm
                  ? Number((dynTotal * (dynRate / 100)).toFixed(2))
                  : Number((dynBalance / dynInstCount).toFixed(2));
                const dynInstallmentsTotal = Number((dynInstCount * dynInstVal).toFixed(2));
                const dynDueDay = extractDueDay(crediarioFirstDueDate || saleFormDate);
                const linkedClientAttCount = getClientAttachmentCount(selectedClientRecord);

                return (
                  <div className="p-4 rounded-xl bg-[#09090B] border border-white/[0.12] flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-200">
                        Resumo Dinâmico do Contrato (2 Páginas)
                      </span>
                      <span className="text-[11px] text-zinc-400 tabular-nums">
                        Emissão: <strong className="text-white">{formatLocalDateBR(saleFormDate)}</strong> • Vencimento todo dia{' '}
                        <strong className="text-white">{dynDueDay}</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-[11px] text-zinc-400 block">Valor Total do Aparelho</span>
                        <strong className="text-sm font-bold text-white tabular-nums block mt-0.5">
                          {money(dynTotal)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[11px] text-zinc-400 block">Entrada Paga</span>
                        <strong className="text-sm font-bold text-zinc-100 tabular-nums block mt-0.5">
                          {dynDown > 0 ? money(dynDown) : 'Sem entrada'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[11px] text-zinc-400 block">Total em Parcelas</span>
                        <strong className="text-sm font-bold text-white tabular-nums block mt-0.5">
                          {money(dynInstallmentsTotal)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[11px] text-zinc-400 block">Plano de Pagamento</span>
                        <strong className="text-sm font-bold text-white tabular-nums block mt-0.5">
                          {dynInstCount} {dynInstCount === 1 ? 'parcela' : 'parcelas'} de {money(dynInstVal)}
                        </strong>
                        <span className="text-[10px] text-zinc-400 block mt-0.5 tabular-nums">
                          Vencimento todo dia {dynDueDay}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5 text-zinc-300">
                        <span className="text-zinc-400">Anexo I do Cliente:</span>
                        {CLIENT_ATTACHMENT_SLOTS.map((slot) => {
                          const hasImg = Boolean(selectedClientRecord?.[slot.key]);
                          return (
                            <span
                              key={slot.key}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium ${
                                hasImg
                                  ? 'bg-white/[0.08] border-white/[0.18] text-white'
                                  : 'bg-white/[0.02] border-white/[0.08] text-zinc-500'
                              }`}
                            >
                              {hasImg && <FileCheck2 size={10} />}
                              <span>{slot.shortLabel}</span>
                            </span>
                          );
                        })}
                      </div>
                      <span className="text-[10px] text-zinc-400 tabular-nums">
                        {selectedClientRecord
                          ? `${linkedClientAttCount}/3 documentos salvos no perfil`
                          : 'Selecione ou cadastre um cliente acima'}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              disabled={isSubmittingSale}
              onClick={() => {
                setShowSaleForm(false);
                setSaleToEdit(null);
                onClearPreselectedClient?.();
              }}
              className="h-12 px-6 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-300 rounded-xl font-semibold text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmittingSale}
              className="flex-1 h-12 bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] rounded-xl font-bold text-xs sm:text-sm shadow-[0_4px_16px_rgba(255,255,255,0.14)] hover:brightness-95 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmittingSale
                ? 'Processando...'
                : saleToEdit
                  ? saleTypeForm === 'crediario'
                    ? 'Salvar Alterações no Contrato'
                    : 'Salvar Alterações no Recibo'
                  : saleTypeForm === 'crediario'
                    ? 'Confirmar Venda e Emitir Contrato'
                    : 'Confirmar Venda e Gerar Recibo'}
            </button>
          </div>
        </form>
      </motion.div>
    );
  }

  return (
    <div className="flex flex-col gap-5 animate-view-enter">
      {/* Header & Barra de Ações */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Vendas & Recebíveis
            </h1>
            <p className="text-xs sm:text-[13px] text-zinc-400 mt-0.5">
              Gestão de vendas Pix, Cartão de Crédito e Crediário da Loja
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowSaleForm(true);
              setSaleToEdit(null);
            }}
            className="h-10 px-4 bg-white hover:bg-zinc-200 text-[#09090B] transition-colors rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer w-full sm:w-auto"
          >
            <Plus size={15} strokeWidth={2.6} />
            <span>Nova Operação</span>
          </button>
        </div>

        {/* Barra secundária compacta em linha única */}
        <div className="grid grid-cols-3 sm:flex sm:items-center gap-2">
          <button
            type="button"
            onClick={onQuickPayment}
            className="h-9 px-2.5 sm:px-3.5 bg-[#121215] hover:bg-white/[0.06] border border-white/[0.08] text-zinc-200 rounded-xl text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <DollarSign size={13} className="text-zinc-400 shrink-0" />
            <span className="truncate">Quitar Parcela</span>
          </button>

          <button
            type="button"
            onClick={onQuickAdvance}
            className="h-9 px-2.5 sm:px-3.5 bg-[#121215] hover:bg-white/[0.06] border border-white/[0.08] text-zinc-200 rounded-xl text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Zap size={13} className="text-zinc-400 shrink-0" />
            <span className="truncate">Antecipar</span>
          </button>

          <button
            type="button"
            onClick={onDownloadReportPDF}
            className="h-9 px-2.5 sm:px-3.5 bg-[#121215] hover:bg-white/[0.06] border border-white/[0.08] text-zinc-200 rounded-xl text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileText size={13} className="text-zinc-400 shrink-0" />
            <span className="truncate">Documentos</span>
          </button>
        </div>
      </div>

      {/* Filtros & Busca */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div className="grid grid-cols-3 md:flex bg-[#121215] border border-white/[0.08] rounded-xl p-1 gap-1 w-full md:w-auto">
          <button
            type="button"
            onClick={() => setFilterStatus('Todos')}
            className={`h-8 px-2.5 sm:px-3.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-figure ${
              filterStatus === 'Todos'
                ? 'bg-white text-[#09090B]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Todas ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('Atrasados')}
            className={`h-8 px-2.5 sm:px-3.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-figure inline-flex items-center justify-center gap-1.5 ${
              filterStatus === 'Atrasados'
                ? 'bg-white text-[#09090B]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
            <span>Atrasados ({overdueCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('Hoje')}
            className={`h-8 px-2.5 sm:px-3.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-figure inline-flex items-center justify-center gap-1.5 ${
              filterStatus === 'Hoje'
                ? 'bg-white text-[#09090B]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
            <span>Hoje ({dueTodayCount})</span>
          </button>
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
            size={15}
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar cliente ou aparelho..."
            className="h-10 w-full bg-[#121215] border border-white/[0.08] focus:border-white/25 rounded-xl pl-10 pr-4 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
          />
        </div>
      </div>

      {/* Lista Vazia */}
      {filteredSales.length === 0 ? (
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-12 sm:p-16 flex flex-col items-center justify-center text-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/[0.08] text-zinc-300 grid place-items-center">
            {filterStatus === 'Atrasados' ? (
              <AlertCircle size={26} />
            ) : filterStatus === 'Hoje' ? (
              <Calendar size={26} />
            ) : (
              <CheckCircle2 size={26} />
            )}
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white">
            {filterStatus === 'Atrasados'
              ? 'Nenhum contrato em atraso'
              : filterStatus === 'Hoje'
                ? 'Sem vencimentos para hoje'
                : 'Nenhum contrato ativo encontrado'}
          </h3>
          <p className="max-w-md text-xs text-zinc-400 leading-relaxed">
            {filterStatus === 'Atrasados'
              ? 'Sua carteira está adimplente. Não existem parcelas vencidas em aberto.'
              : filterStatus === 'Hoje'
                ? 'Não há parcelas com vencimento programado para a data de hoje.'
                : 'Todos os contratos quitados permanecem registrados no histórico da aba Clientes.'}
          </p>
          {filterStatus !== 'Todos' && (
            <button
              type="button"
              onClick={() => setFilterStatus('Todos')}
              className="h-10 px-5 bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.1] rounded-xl text-xs font-semibold text-zinc-200 cursor-pointer"
            >
              Ver todos os contratos ativos
            </button>
          )}
        </div>
      ) : (
        <>
          {/* MOBILE VIEW: Cards Executivos Compactos */}
          <div className="flex flex-col gap-3 lg:hidden">
            {filteredSales.map((sale) => {
              const sInstallments = installments.filter((i) => i.saleId === sale.id);
              const isReceiptSale = sale.saleType === 'pix' || sale.saleType === 'credit_card';
              const modalityBadge = getSaleModalityBadge(sale);
              const paidCount = isReceiptSale ? 1 : sInstallments.filter((i) => i.status === 'Pago').length;
              const totalCount = isReceiptSale ? 1 : sale.installmentsCount;
              const progressPercent = isReceiptSale
                ? 100
                : totalCount > 0
                  ? (paidCount / totalCount) * 100
                  : 0;
              const isExpanded = !isReceiptSale && expandedSaleId === sale.id;
              const isSigned = Boolean(sale.isSigned || sale.signature?.signed || sale.signatureImage || sale.signature?.signatureImage);

              return (
                <div
                  key={sale.id}
                  className="bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden"
                >
                  <div className="p-4 flex flex-col gap-3">
                    <div
                      onClick={() => {
                        if (isReceiptSale) {
                          onViewContract(sale);
                        } else {
                          setExpandedSaleId(isExpanded ? null : sale.id);
                        }
                      }}
                      className="flex items-start justify-between gap-2.5 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.1] text-zinc-200 flex items-center justify-center font-bold text-sm shrink-0">
                          {sale.client.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <strong className="text-sm font-semibold text-white block truncate">
                              {sale.client}
                            </strong>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${modalityBadge.className}`}
                            >
                              {modalityBadge.label}
                            </span>
                          </div>
                          <span className="text-xs text-zinc-400 block truncate mt-0.5">
                            {sale.productName}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0">
                        {isReceiptSale ? (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-zinc-300 bg-white/[0.04] px-2 py-0.5 rounded-md border border-white/[0.08]">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80" />
                            {sale.saleType === 'pix'
                              ? 'À vista'
                              : `${sale.cardInstallments || sale.installmentsCount || 1}x Cartão`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-zinc-300 bg-white/[0.04] px-2 py-0.5 rounded-md border border-white/[0.08]">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isSigned ? 'bg-emerald-400/80' : 'bg-zinc-400'
                              }`}
                            />
                            {isSigned ? 'Assinado' : 'Pendente'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/[0.06] text-xs">
                      <div>
                        <span className="text-[11px] text-zinc-500 block">Total</span>
                        <strong className="text-white font-semibold tabular-figure block mt-0.5">
                          {money(sale.total)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[11px] text-zinc-500 block">Lucro</span>
                        <strong className="text-zinc-200 font-semibold tabular-figure block mt-0.5">
                          +{money(sale.profit)}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-zinc-500 block">
                          {isReceiptSale ? 'Status' : 'Progresso'}
                        </span>
                        <strong className="text-zinc-200 font-semibold tabular-figure block mt-0.5">
                          {isReceiptSale ? 'Quitada' : `${paidCount}/${totalCount}`}
                        </strong>
                      </div>
                    </div>

                    <div className="h-1 w-full bg-white/[0.06] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-zinc-200 transition-all duration-300"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>

                    {/* Ações Mobile: até 2 botões principais + menu ••• */}
                    <div className="flex items-center gap-2 pt-0.5">
                      {!isReceiptSale && (
                        <button
                          type="button"
                          onClick={() => setExpandedSaleId(isExpanded ? null : sale.id)}
                          className={`flex-1 h-9 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                            isExpanded
                              ? 'bg-white text-[#09090B] border-white'
                              : 'bg-white/[0.04] text-zinc-200 border-white/[0.08] hover:border-white/20'
                          }`}
                        >
                          <DollarSign size={13} />
                          <span>{isExpanded ? 'Ocultar' : 'Parcelas'}</span>
                          <ChevronDown
                            size={13}
                            className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onViewContract(sale)}
                        className="flex-1 h-9 px-3 rounded-xl border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FileText size={13} className="text-zinc-400" />
                        <span>{isReceiptSale ? 'Recibo' : 'Documento'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleToggleSaleMenu(e, sale)}
                        className="h-9 w-9 rounded-xl border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 hover:text-white grid place-items-center transition-colors cursor-pointer shrink-0"
                        aria-label="Mais opções"
                      >
                        <MoreHorizontal size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Parcelas Expandidas (Mobile Touch-Friendly) */}
                  {isExpanded && (
                    <div className="border-t border-white/[0.08] bg-[#09090B]/80 p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-300">Cronograma de Parcelas</span>
                        <button
                          type="button"
                          onClick={() => onShareSaleTableWhatsApp(sale)}
                          className="h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <MessageCircle size={12} className="text-zinc-400" />
                          <span>Enviar Tabela</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {sInstallments
                          .sort((a, b) => a.number - b.number)
                          .map((inst) => {
                            const isPaid = inst.status === 'Pago';
                            const dueDateObj = parseDateToMidnight(inst.dueDate);
                            const isOverdue = !isPaid && dueDateObj.getTime() < todayTime.getTime();
                            const isDueToday = !isPaid && dueDateObj.getTime() === todayTime.getTime();

                            return (
                              <div
                                key={inst.id}
                                className="p-3 rounded-xl border border-white/[0.08] bg-[#121215] flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                        isPaid
                                          ? 'bg-emerald-400/80'
                                          : isOverdue
                                            ? 'bg-red-400'
                                            : isDueToday
                                              ? 'bg-amber-300'
                                              : 'bg-zinc-500'
                                      }`}
                                    />
                                    <span className="text-xs font-medium text-zinc-300">
                                      Parcela {inst.number}/{totalCount}
                                    </span>
                                    {isOverdue && <span className="text-[10px] text-red-400">· Atrasada</span>}
                                    {isDueToday && <span className="text-[10px] text-amber-300">· Hoje</span>}
                                  </div>
                                  <p className="text-sm font-bold text-white tabular-figure mt-0.5">
                                    {money(inst.value)}
                                  </p>
                                  <span className="text-[11px] text-zinc-500 tabular-figure">
                                    Venc: {formatLocalDateBR(inst.dueDate)}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {isPaid ? (
                                    <button
                                      type="button"
                                      onClick={() => onViewReceipt(inst)}
                                      className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-medium cursor-pointer"
                                    >
                                      Recibo
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => onShareInstallmentWhatsApp(sale, inst)}
                                        className="h-8 w-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-300 grid place-items-center cursor-pointer"
                                        title="Cobrar no WhatsApp"
                                      >
                                        <MessageCircle size={14} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onPayInstallment(inst)}
                                        className="h-8 px-3 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-xs font-bold cursor-pointer"
                                      >
                                        Quitar
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* DESKTOP VIEW: Tabela Executiva */}
          <div className="hidden lg:block bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] font-medium uppercase tracking-wider text-zinc-500 h-11">
                    <th className="px-5 py-3">Comprador / Modalidade</th>
                    <th className="px-4 py-3">Produto</th>
                    <th className="px-4 py-3 text-right">Valor Total</th>
                    <th className="px-4 py-3 text-right">Lucro</th>
                    <th className="px-4 py-3 text-center">Quitação</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-5 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                  {filteredSales.map((sale) => {
                    const sInstallments = installments.filter((i) => i.saleId === sale.id);
                    const isReceiptSale = sale.saleType === 'pix' || sale.saleType === 'credit_card';
                    const modalityBadge = getSaleModalityBadge(sale);
                    const paidCount = isReceiptSale ? 1 : sInstallments.filter((i) => i.status === 'Pago').length;
                    const totalCount = isReceiptSale ? 1 : sale.installmentsCount;
                    const progressPercent = isReceiptSale
                      ? 100
                      : totalCount > 0
                        ? (paidCount / totalCount) * 100
                        : 0;
                    const isExpanded = !isReceiptSale && expandedSaleId === sale.id;
                    const isSigned = Boolean(sale.isSigned || sale.signature?.signed || sale.signatureImage || sale.signature?.signatureImage);

                    return (
                      <Fragment key={sale.id}>
                        <tr className="hover:bg-white/[0.02] transition-colors h-20">
                          <td
                            className="px-5 py-3 cursor-pointer"
                            onClick={() => {
                              if (isReceiptSale) onViewContract(sale);
                              else setExpandedSaleId(isExpanded ? null : sale.id);
                            }}
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.1] text-zinc-200 flex items-center justify-center font-bold text-sm shrink-0">
                                {sale.client.charAt(0).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <strong className="text-white font-semibold text-sm truncate max-w-[180px]">
                                    {sale.client}
                                  </strong>
                                  <span
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${modalityBadge.className}`}
                                  >
                                    {modalityBadge.label}
                                  </span>
                                  {!isReceiptSale && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400 bg-white/[0.04] px-2 py-0.5 rounded-md border border-white/[0.08]">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${
                                          isSigned ? 'bg-emerald-400/80' : 'bg-zinc-400'
                                        }`}
                                      />
                                      {isSigned ? 'Assinado' : 'Pendente'}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-zinc-500 font-mono tabular-figure block mt-0.5">
                                  #{sale.id.substring(0, 8).toUpperCase()}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td
                            className="px-4 py-3 cursor-pointer"
                            onClick={() => {
                              if (isReceiptSale) onViewContract(sale);
                              else setExpandedSaleId(isExpanded ? null : sale.id);
                            }}
                          >
                            <span className="text-sm font-medium text-zinc-200 block">{sale.productName}</span>
                            <span className="text-[11px] text-zinc-500 tabular-figure block mt-0.5">
                              {formatLocalDateBR(sale.date || sale.createdAt)}
                            </span>
                          </td>

                          <td
                            className="px-4 py-3 text-right cursor-pointer"
                            onClick={() => {
                              if (isReceiptSale) onViewContract(sale);
                              else setExpandedSaleId(isExpanded ? null : sale.id);
                            }}
                          >
                            <strong className="text-white text-sm font-bold tabular-figure block">
                              {money(sale.total)}
                            </strong>
                            {sale.saleType === 'pix' ? (
                              <span className="text-[11px] text-zinc-400 tabular-figure block mt-0.5">
                                À vista confirmado
                              </span>
                            ) : sale.saleType === 'credit_card' ? (
                              <span className="text-[11px] text-zinc-400 tabular-figure block mt-0.5">
                                {Number(sale.downPayment) > 0 &&
                                (sale.cardFinancedAmount !== undefined || Number(sale.downPayment) < sale.total)
                                  ? `Entrada ${money(sale.downPayment)} + `
                                  : ''}
                                {sale.cardInstallments || sale.installmentsCount || 1}x de{' '}
                                {money(sale.cardInstallmentValue || sale.installmentValue || sale.total)}
                              </span>
                            ) : sale.isInterestOnly ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300 border border-white/[0.1] text-[10px] font-medium mt-0.5 tabular-figure">
                                Juros {sale.interestRate}% a.m.
                              </span>
                            ) : (
                              <span className="text-[11px] text-zinc-400 tabular-figure block mt-0.5">
                                {sale.installmentsCount}x de {money(sale.installmentValue)}
                              </span>
                            )}
                          </td>

                          <td
                            className="px-4 py-3 text-right cursor-pointer"
                            onClick={() => {
                              if (isReceiptSale) onViewContract(sale);
                              else setExpandedSaleId(isExpanded ? null : sale.id);
                            }}
                          >
                            <strong className="text-zinc-100 text-sm font-bold tabular-figure block">
                              +{money(sale.profit)}
                            </strong>
                            <span className="text-[11px] text-zinc-500 block mt-0.5">
                              {isReceiptSale ? 'Realizado' : 'Previsto'}
                            </span>
                          </td>

                          <td
                            className="px-4 py-3 cursor-pointer"
                            onClick={() => {
                              if (isReceiptSale) onViewContract(sale);
                              else setExpandedSaleId(isExpanded ? null : sale.id);
                            }}
                          >
                            <div className="flex flex-col max-w-[136px] mx-auto w-full gap-1.5">
                              <div className="flex items-center justify-between text-[11px] tabular-figure">
                                <span className="text-zinc-400">
                                  {isReceiptSale ? 'À vista/Cartão' : `${paidCount}/${totalCount}`}
                                </span>
                                <span className="font-semibold text-zinc-200">{Math.round(progressPercent)}%</span>
                              </div>
                              <div className="h-1 w-full bg-white/[0.06] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-zinc-200 transition-all duration-300"
                                  style={{ width: `${progressPercent}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          <td
                            className="px-4 py-3 text-center cursor-pointer"
                            onClick={() => {
                              if (isReceiptSale) onViewContract(sale);
                              else setExpandedSaleId(isExpanded ? null : sale.id);
                            }}
                          >
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border bg-white/[0.04] border-white/[0.08] text-zinc-300">
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  sale.status === 'Ativa' ? 'bg-zinc-300' : 'bg-emerald-400/80'
                                }`}
                              />
                              {sale.status === 'Ativa' ? 'Ativa' : 'Liquidada'}
                            </span>
                          </td>

                          <td className="px-5 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {!isReceiptSale && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedSaleId(isExpanded ? null : sale.id)}
                                  className={`h-8 px-2.5 rounded-lg border transition-colors flex items-center gap-1 text-xs font-semibold cursor-pointer shrink-0 ${
                                    isExpanded
                                      ? 'bg-white text-[#09090B] border-white'
                                      : 'border-white/[0.08] bg-white/[0.04] text-zinc-200 hover:border-white/[0.2]'
                                  }`}
                                  title={isExpanded ? 'Ocultar Parcelas' : 'Receber / Ver Parcelas'}
                                >
                                  <DollarSign size={12} />
                                  <span>Parcelas</span>
                                  <ChevronDown
                                    size={12}
                                    className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                                  />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => onViewContract(sale)}
                                className="h-8 px-2.5 rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-200 hover:bg-white hover:text-[#09090B] transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0"
                                title={isReceiptSale ? 'Ver Recibo de Venda' : 'Ver Contrato'}
                              >
                                <FileText size={12} />
                                <span>{isReceiptSale ? 'Recibo' : 'Documento'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => handleToggleSaleMenu(e, sale)}
                                className="h-8 w-8 rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:text-white hover:border-white/25 transition-colors grid place-items-center cursor-pointer shrink-0"
                                title="Mais opções"
                              >
                                <MoreHorizontal size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-[#09090B]/80 border-b border-white/[0.08]">
                            <td colSpan={7} className="p-6">
                              <div className="flex flex-col gap-4 animate-view-enter">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div>
                                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                                      <span>Cronograma de Liquidação</span>
                                      {sInstallments.some((i) => i.status === 'Pendente') && (
                                        <span className="px-2 py-0.5 rounded-md bg-white/[0.06] text-zinc-300 text-[11px] font-medium border border-white/[0.1] tabular-figure">
                                          {sInstallments.filter((i) => i.status === 'Pendente').length} em aberto
                                        </span>
                                      )}
                                    </h4>
                                    <p className="text-xs text-zinc-500 mt-0.5">
                                      Registre quitações individuais, envie cobranças por WhatsApp ou antecipe parcelas
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => onShareSaleTableWhatsApp(sale)}
                                      className="h-9 px-3.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 rounded-xl text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <MessageCircle size={14} className="text-zinc-400" />
                                      <span>Compartilhar Tabela</span>
                                    </button>
                                    {sInstallments.some((i) => i.status === 'Pendente') && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenAdvanceModal(sale)}
                                        className="h-9 px-3.5 bg-white/[0.06] hover:bg-white hover:text-[#09090B] border border-white/[0.12] text-zinc-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                                      >
                                        <Zap size={14} />
                                        <span>Antecipar Parcelas</span>
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
                                  {sInstallments
                                    .sort((a, b) => a.number - b.number)
                                    .map((inst) => {
                                      const isPaid = inst.status === 'Pago';
                                      const dueDateObj = parseDateToMidnight(inst.dueDate);
                                      const isOverdue = !isPaid && dueDateObj.getTime() < todayTime.getTime();
                                      const isDueToday = !isPaid && dueDateObj.getTime() === todayTime.getTime();

                                      return (
                                        <div
                                          key={inst.id}
                                          className="p-3.5 rounded-xl border border-white/[0.08] bg-[#121215] flex flex-col justify-between gap-3"
                                        >
                                          <div>
                                            <div className="flex items-center justify-between gap-1">
                                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                                                <span
                                                  className={`w-1.5 h-1.5 rounded-full ${
                                                    isPaid
                                                      ? 'bg-emerald-400/80'
                                                      : isOverdue
                                                        ? 'bg-red-400'
                                                        : isDueToday
                                                          ? 'bg-amber-300'
                                                          : 'bg-zinc-500'
                                                  }`}
                                                />
                                                Parcela {inst.number}
                                                {isOverdue ? ' · Atrasada' : isDueToday ? ' · Hoje' : ''}
                                              </span>
                                              {isPaid ? (
                                                <Check size={12} className="text-emerald-400/80" />
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() => onEditDueDate(inst)}
                                                  className="w-6 h-6 rounded-md bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-400 hover:text-white grid place-items-center transition-colors cursor-pointer"
                                                  title="Alterar prazo de vencimento"
                                                >
                                                  <Calendar size={11} />
                                                </button>
                                              )}
                                            </div>
                                            <p className="text-sm font-bold text-white tabular-figure mt-1">
                                              {money(inst.value)}
                                            </p>
                                            {isPaid ? (
                                              <span className="text-[11px] text-zinc-500 tabular-figure block mt-0.5">
                                                {formatLocalDateBR(inst.dueDate)}
                                              </span>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() => onEditDueDate(inst)}
                                                className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer tabular-figure"
                                                title="Clique para alterar o prazo de vencimento"
                                              >
                                                <span>{formatLocalDateBR(inst.dueDate)}</span>
                                              </button>
                                            )}
                                          </div>

                                          {isPaid ? (
                                            <button
                                              type="button"
                                              onClick={() => onViewReceipt(inst)}
                                              className="w-full h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-[11px] font-semibold cursor-pointer transition-colors"
                                            >
                                              Ver Recibo
                                            </button>
                                          ) : (
                                            <div className="grid grid-cols-2 gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => onPayInstallment(inst)}
                                                className="h-8 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[11px] font-bold cursor-pointer transition-colors"
                                              >
                                                Quitar
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => onShareInstallmentWhatsApp(sale, inst)}
                                                className="h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                              >
                                                <MessageCircle size={11} className="text-zinc-400" />
                                                <span>Cobrar</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Menu Flutuante ••• (Renderizado em portal para nunca ser cortado) */}
      {openMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              top: openMenu.top !== undefined ? `${openMenu.top}px` : undefined,
              bottom: openMenu.bottom !== undefined ? `${openMenu.bottom}px` : undefined,
              right: `${openMenu.right}px`,
            }}
            className="fixed z-50 w-52 rounded-xl bg-[#121215] border border-white/[0.12] p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.85)] flex flex-col gap-0.5"
          >
            {(() => {
              const target = openMenu.sale;
              const isReceipt = target.saleType === 'pix' || target.saleType === 'credit_card';
              const targetInsts = installments.filter((i) => i.saleId === target.id);
              const hasPending = !isReceipt && targetInsts.some((i) => i.status === 'Pendente');
              const isSigned = Boolean(target.isSigned || target.signature?.signed || target.signatureImage || target.signature?.signatureImage);

              return (
                <>
                  {hasPending && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenAdvanceModal(target);
                      }}
                      className="w-full h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/[0.08] hover:text-white flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Zap size={13} className="text-zinc-400" />
                      <span>Antecipar Parcelas</span>
                    </button>
                  )}

                  {!isReceipt && target.isInterestOnly && target.status === 'Ativa' && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        const pending = targetInsts.find((i) => i.status === 'Pendente');
                        if (pending) {
                          onOpenAmortize(pending);
                        } else {
                          onShowToast('Não há parcelas pendentes para amortizar nesta venda.', 'error');
                        }
                      }}
                      className="w-full h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/[0.08] hover:text-white flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Minus size={13} className="text-zinc-400" />
                      <span>Amortizar Principal</span>
                    </button>
                  )}

                  {!isReceipt && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenShareSignModal(target);
                      }}
                      className="w-full h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/[0.08] hover:text-white flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <PenTool size={13} className="text-zinc-400" />
                      <span>Link de Assinatura</span>
                    </button>
                  )}

                  {!isReceipt && isSigned && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenAuditModal(target);
                      }}
                      className="w-full h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/[0.08] hover:text-white flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <ShieldCheck size={13} className="text-zinc-400" />
                      <span>Auditoria Digital</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDownloadContract(target);
                    }}
                    className="w-full h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/[0.08] hover:text-white flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <Download size={13} className="text-zinc-400" />
                    <span>{isReceipt ? 'Baixar PDF do Recibo' : 'Baixar PDF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setSaleToEdit(target);
                      setShowSaleForm(true);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="w-full h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-200 hover:bg-white/[0.08] hover:text-white flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <Pencil size={13} className="text-zinc-400" />
                    <span>{isReceipt ? 'Editar Venda' : 'Editar Contrato'}</span>
                  </button>

                  <div className="my-1 border-t border-white/[0.08]" />

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onDeleteSale(target);
                    }}
                    className="w-full h-9 px-2.5 rounded-lg text-xs font-medium text-red-400 hover:bg-red-500/10 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>{isReceipt ? 'Excluir Venda' : 'Excluir Contrato'}</span>
                  </button>
                </>
              );
            })()}
          </div>,
          document.body
        )}
    </div>
  );
}
