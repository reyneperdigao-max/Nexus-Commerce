import { useEffect, useMemo, useState, type FormEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Search,
  History,
  ChevronDown,
  ShoppingBag,
  Minus,
  PenTool,
  ShieldCheck,
  FileText,
  Download,
  Pencil,
  Trash2,
  MessageCircle,
  User,
  UserPlus,
  Check,
  X,
  Briefcase,
  Calendar,
  Phone,
  MapPin,
  CreditCard,
  Smartphone,
  ChevronRight,
  Upload,
  FileCheck2,
  Eye,
  Mail,
  Wallet,
  RefreshCw,
  Link2,
  Copy,
  ExternalLink,
} from 'lucide-react';
import { Client, Installment, Sale } from '../../types';
import { formatLocalDateBR, parseDateSafe, parseDateToMidnight } from '../../lib/dateUtils';
import { calculateSaleInvestment } from '../../lib/investmentUtils';
import {
  CLIENT_ATTACHMENT_SLOTS,
  ClientAttachmentKey,
  compressDocumentImage,
  getClientAttachmentCount,
} from '../../lib/attachmentUtils';
import {
  buildWhatsAppDirectUrl,
  copyTextToClipboard,
  getIdfaceStatusMeta,
} from '../../lib/idfaceClient';

interface ClientsViewProps {
  clients: Client[];
  sales: Sale[];
  installments: Installment[];
  clientsList: string[];
  filteredClients: string[];
  selectedClient: string | null;
  setSelectedClient: (client: string | null) => void;
  expandedSaleId: string | null;
  setExpandedSaleId: (id: string | null) => void;
  searchTerm: string;
  setSearchTerm: (val: string) => void;
  todayTime: Date;
  money: (val: number) => string;
  openNewClientModal?: boolean;
  onClearOpenNewClientModal?: () => void;
  onAddClient: (c: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Client | null>;
  onUpdateClient: (id: string, updates: Partial<Client>) => Promise<boolean>;
  onDeleteClientProfile: (id: string) => Promise<boolean>;
  onOpenConfirm: (title: string, message: string, onConfirm: () => void) => void;
  onOpenAmortize: (pendingInst: Installment) => void;
  onOpenShareSignModal: (sale: Sale) => void;
  onOpenAuditModal: (sale: Sale) => void;
  onViewContract: (sale: Sale) => void;
  onDownloadContract: (sale: Sale) => void;
  onEditSale: (sale: Sale) => void;
  onDeleteSale: (sale: Sale) => void;
  onPayInstallment: (inst: Installment) => void;
  onEditDueDate: (inst: Installment) => void;
  onUpdateInstallmentDueDate: (
    installmentId: string,
    newDueDateStr: string,
    scope?: 'single' | 'following'
  ) => Promise<{ success: boolean; updatedCount: number }>;
  onViewReceipt: (inst: Installment) => void;
  onShareInstallmentWhatsApp: (sale: Sale, inst: Installment) => void;
  onShareSaleTableWhatsApp: (sale: Sale) => void;
  onUpdateSaleCost: (saleId: string, costPrice: number) => Promise<boolean>;
  onStartNewSaleForClient?: (client: Client) => void;
  onGenerateIdfaceCadastro: (client: Client) => Promise<{
    client: Client;
    cadastroId: string;
    link: string;
    status: string;
  }>;
  onSyncIdfaceClient: (
    clientId?: string,
    forceRefresh?: boolean
  ) => Promise<{ updatedClientsCount: number; updatedSalesCount: number }>;
  onGenerateIdfaceContract: (
    sale: Sale,
    clientRecord?: Client | null
  ) => Promise<{
    sale: Sale;
    contratoId: string;
    link: string;
    status: string;
  }>;
  onSyncIdfaceSale: (
    saleId: string,
    forceRefresh?: boolean
  ) => Promise<{ updatedClientsCount: number; updatedSalesCount: number }>;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

function getSaleModalityBadge(sale: Sale) {
  if (sale.saleType === 'pix') {
    return {
      label: 'Pix',
      className: 'bg-white/[0.08] text-zinc-100 border-white/[0.14]',
    };
  }
  if (sale.saleType === 'credit_card') {
    return {
      label: 'Crédito',
      className: 'bg-white/[0.08] text-zinc-100 border-white/[0.14]',
    };
  }
  return {
    label: 'Crediário',
    className: 'bg-white/[0.05] text-zinc-200 border-white/[0.10]',
  };
}

export function ClientsView({
  clients,
  sales,
  installments,
  clientsList,
  filteredClients,
  selectedClient,
  setSelectedClient,
  expandedSaleId,
  setExpandedSaleId,
  searchTerm,
  setSearchTerm,
  todayTime,
  money,
  openNewClientModal,
  onClearOpenNewClientModal,
  onAddClient,
  onUpdateClient,
  onDeleteClientProfile,
  onOpenConfirm,
  onOpenAmortize,
  onOpenShareSignModal,
  onOpenAuditModal,
  onViewContract,
  onDownloadContract,
  onEditSale,
  onDeleteSale,
  onPayInstallment,
  onEditDueDate,
  onUpdateInstallmentDueDate,
  onViewReceipt,
  onShareInstallmentWhatsApp,
  onShareSaleTableWhatsApp,
  onUpdateSaleCost,
  onStartNewSaleForClient,
  onGenerateIdfaceCadastro,
  onSyncIdfaceClient,
  onGenerateIdfaceContract,
  onSyncIdfaceSale,
  onShowToast,
}: ClientsViewProps) {
  const [editingCostSaleId, setEditingCostSaleId] = useState<string | null>(null);
  const [editingCostValue, setEditingCostValue] = useState<string>('');
  const [savingCostSaleId, setSavingCostSaleId] = useState<string | null>(null);

  const [idfaceCadastroBusy, setIdfaceCadastroBusy] = useState(false);
  const [idfaceClientSyncBusy, setIdfaceClientSyncBusy] = useState(false);
  const [idfaceGlobalSyncBusy, setIdfaceGlobalSyncBusy] = useState(false);
  const [idfaceCopiedKey, setIdfaceCopiedKey] = useState<string | null>(null);
  const [idfaceSaleBusyId, setIdfaceSaleBusyId] = useState<string | null>(null);
  const [idfaceSaleSyncBusyId, setIdfaceSaleSyncBusyId] = useState<string | null>(null);

  // Quick IDface Modal (top of Clients tab)
  const [showQuickIdfaceModal, setShowQuickIdfaceModal] = useState(false);
  const [quickIdfaceMode, setQuickIdfaceMode] = useState<'existing' | 'new'>('existing');
  const [quickIdfaceSearch, setQuickIdfaceSearch] = useState('');
  const [quickIdfaceSelectedClientId, setQuickIdfaceSelectedClientId] = useState<string>('');
  const [quickIdfaceName, setQuickIdfaceName] = useState('');
  const [quickIdfaceCpf, setQuickIdfaceCpf] = useState('');
  const [quickIdfacePhone, setQuickIdfacePhone] = useState('');
  const [quickIdfaceEmail, setQuickIdfaceEmail] = useState('');
  const [quickIdfaceBusy, setQuickIdfaceBusy] = useState(false);
  const [quickIdfaceResult, setQuickIdfaceResult] = useState<{
    client: Client;
    link: string;
    status: string;
  } | null>(null);

  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClientRecord, setEditingClientRecord] = useState<Client | null>(null);
  const [clientNameInput, setClientNameInput] = useState('');
  const [clientCpfInput, setClientCpfInput] = useState('');
  const [clientRgInput, setClientRgInput] = useState('');
  const [clientPhoneInput, setClientPhoneInput] = useState('');
  const [clientEmailInput, setClientEmailInput] = useState('');
  const [clientAddressInput, setClientAddressInput] = useState('');
  const [clientIncomeInput, setClientIncomeInput] = useState('');
  const [clientNotesInput, setClientNotesInput] = useState('');
  const [clientAttachments, setClientAttachments] = useState<
    Partial<Record<ClientAttachmentKey, string>>
  >({});
  const [uploadingSlot, setUploadingSlot] = useState<ClientAttachmentKey | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{ label: string; src: string } | null>(
    null
  );
  const [savingClient, setSavingClient] = useState(false);

  // Vencimento das Parcelas (somente na edição de cliente com parcelas em aberto)
  const [applyDueDateChange, setApplyDueDateChange] = useState(false);
  const [dueDateSaleId, setDueDateSaleId] = useState('');
  const [dueDayInput, setDueDayInput] = useState('');
  const [dueMonthInput, setDueMonthInput] = useState('');
  const [dueYearInput, setDueYearInput] = useState('');
  const [dueDateScope, setDueDateScope] = useState<'single' | 'following'>('single');

  const MONTH_NAMES_PT = [
    { value: 1, label: 'Janeiro' },
    { value: 2, label: 'Fevereiro' },
    { value: 3, label: 'Março' },
    { value: 4, label: 'Abril' },
    { value: 5, label: 'Maio' },
    { value: 6, label: 'Junho' },
    { value: 7, label: 'Julho' },
    { value: 8, label: 'Agosto' },
    { value: 9, label: 'Setembro' },
    { value: 10, label: 'Outubro' },
    { value: 11, label: 'Novembro' },
    { value: 12, label: 'Dezembro' },
  ];

  const getClientOpenContracts = (client: Client | null | undefined) => {
    if (!client) return [];
    const normName = client.name.trim().toLowerCase();
    const matchedSales = sales.filter(
      (s) =>
        (!client.id.startsWith('legacy::') && s.clientId === client.id) ||
        s.client.trim().toLowerCase() === normName
    );
    const matchedSaleIds = new Set(matchedSales.map((s) => s.id));
    const saleById = new Map(matchedSales.map((s) => [s.id, s]));

    const grouped = new Map<
      string,
      {
        saleId: string;
        productName: string;
        pending: Installment[];
        paidCount: number;
      }
    >();

    installments.forEach((inst) => {
      const belongs =
        (inst.saleId && matchedSaleIds.has(inst.saleId)) ||
        inst.client.trim().toLowerCase() === normName;
      if (!belongs) return;
      const key = inst.saleId || `inst::${inst.id}`;
      const existingGroup = grouped.get(key) || {
        saleId: inst.saleId,
        productName: saleById.get(inst.saleId)?.productName || inst.productName || 'Contrato',
        pending: [],
        paidCount: 0,
      };
      if (inst.status === 'Pendente') {
        existingGroup.pending.push(inst);
      } else if (inst.status === 'Pago') {
        existingGroup.paidCount += 1;
      }
      grouped.set(key, existingGroup);
    });

    return Array.from(grouped.values())
      .filter((g) => g.pending.length > 0)
      .map((g) => ({
        ...g,
        pending: [...g.pending].sort((a, b) => a.number - b.number),
      }))
      .sort((a, b) => {
        const da = parseDateToMidnight(a.pending[0].dueDate).getTime();
        const db = parseDateToMidnight(b.pending[0].dueDate).getTime();
        return da - db;
      });
  };

  const editingClientOpenContracts = useMemo(
    () => getClientOpenContracts(editingClientRecord),
    [editingClientRecord, sales, installments]
  );

  const activeDueDateContract = useMemo(() => {
    if (editingClientOpenContracts.length === 0) return null;
    return (
      editingClientOpenContracts.find((c) => c.saleId === dueDateSaleId) ||
      editingClientOpenContracts[0]
    );
  }, [editingClientOpenContracts, dueDateSaleId]);

  const buildClampedDateStr = (year: number, month1Based: number, day: number) => {
    const lastDay = new Date(year, month1Based, 0).getDate();
    const safeDay = Math.min(Math.max(1, day), lastDay);
    return {
      isoDate: `${year}-${String(month1Based).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`,
      brDate: `${String(safeDay).padStart(2, '0')}/${String(month1Based).padStart(2, '0')}/${year}`,
      clamped: safeDay !== day,
    };
  };

  const dueDatePreview = useMemo(() => {
    if (!activeDueDateContract) return null;
    const day = Number(dueDayInput);
    const month = Number(dueMonthInput);
    const year = Number(dueYearInput);
    if (
      !Number.isInteger(day) ||
      day < 1 ||
      day > 31 ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      !Number.isInteger(year) ||
      year < 2020 ||
      year > 2099
    ) {
      return null;
    }

    const targets =
      dueDateScope === 'following'
        ? activeDueDateContract.pending
        : activeDueDateContract.pending.slice(0, 1);

    const items = targets.map((inst, idx) => {
      const monthCursor = new Date(year, month - 1 + idx, 1);
      const formatted = buildClampedDateStr(
        monthCursor.getFullYear(),
        monthCursor.getMonth() + 1,
        day
      );
      return {
        id: inst.id,
        number: inst.number,
        total: inst.total,
        brDate: formatted.brDate,
        clamped: formatted.clamped,
      };
    });

    const first = buildClampedDateStr(year, month, day);
    return {
      firstIsoDate: first.isoDate,
      hasClampedDate: items.some((i) => i.clamped),
      items,
      totalCount: targets.length,
    };
  }, [activeDueDateContract, dueDayInput, dueMonthInput, dueYearInput, dueDateScope]);

  const populateDueDateFromContract = (
    contract: { saleId: string; pending: Installment[] } | null | undefined
  ) => {
    if (!contract || contract.pending.length === 0) {
      setDueDateSaleId('');
      setDueDayInput('');
      setDueMonthInput('');
      setDueYearInput('');
      setDueDateScope('single');
      setApplyDueDateChange(false);
      return;
    }
    const nextPending = contract.pending[0];
    const parsed = parseDateSafe(nextPending.dueDate);
    const fallback = new Date();
    setDueDateSaleId(contract.saleId);
    setDueDayInput(String(parsed ? parsed.day : fallback.getDate()));
    setDueMonthInput(String(parsed ? parsed.month : fallback.getMonth() + 1));
    setDueYearInput(String(parsed ? parsed.year : fallback.getFullYear()));
    setDueDateScope('single');
    setApplyDueDateChange(false);
  };

  const openClientFormModal = (existing?: Client | null) => {
    setEditingClientRecord(existing || null);
    setClientNameInput(existing?.name || '');
    setClientCpfInput(existing?.cpf || '');
    setClientRgInput(existing?.rg || '');
    setClientPhoneInput(existing?.phone || '');
    setClientEmailInput(existing?.email || '');
    setClientAddressInput(existing?.address || '');
    setClientIncomeInput(existing?.income || '');
    setClientNotesInput(existing?.notes || '');
    setClientAttachments({
      documentFront: existing?.documentFront,
      documentBack: existing?.documentBack,
      deliveryProof: existing?.deliveryProof,
    });
    const openContracts = getClientOpenContracts(existing);
    populateDueDateFromContract(openContracts[0]);
    setShowClientModal(true);
  };

  const handleUploadClientAttachment = async (slot: ClientAttachmentKey, file?: File) => {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const compressed = await compressDocumentImage(file);
      setClientAttachments((prev) => ({ ...prev, [slot]: compressed }));
      onShowToast('Documento anexado e otimizado com sucesso!');
    } catch (err: any) {
      onShowToast(err?.message || 'Não foi possível processar a imagem.', 'error');
    } finally {
      setUploadingSlot(null);
    }
  };

  useEffect(() => {
    if (openNewClientModal) {
      openClientFormModal(null);
      onClearOpenNewClientModal?.();
    }
  }, [openNewClientModal, onClearOpenNewClientModal]);

  const handleSaveClientForm = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = clientNameInput.trim();
    if (!cleanName) {
      onShowToast('Informe o nome completo do cliente.', 'error');
      return;
    }

    const duplicate = clients.find(
      (c) =>
        c.name.trim().toLowerCase() === cleanName.toLowerCase() &&
        c.id !== editingClientRecord?.id
    );
    if (duplicate) {
      onShowToast(`Já existe um cliente cadastrado com o nome "${duplicate.name}".`, 'error');
      return;
    }

    const shouldUpdateDueDate = Boolean(
      editingClientRecord && applyDueDateChange && activeDueDateContract?.pending[0]
    );

    if (shouldUpdateDueDate && !dueDatePreview) {
      onShowToast(
        'Informe um dia válido (1 a 31) e um mês/ano válido para atualizar os vencimentos.',
        'error'
      );
      return;
    }

    setSavingClient(true);
    try {
      const payload = {
        name: cleanName,
        cpf: clientCpfInput.trim() || undefined,
        rg: clientRgInput.trim() || undefined,
        phone: clientPhoneInput.trim(),
        email: clientEmailInput.trim() || undefined,
        address: clientAddressInput.trim() || undefined,
        income: clientIncomeInput.trim() || undefined,
        notes: clientNotesInput.trim() || undefined,
        documentFront: clientAttachments.documentFront || undefined,
        documentBack: clientAttachments.documentBack || undefined,
        deliveryProof: clientAttachments.deliveryProof || undefined,
      };

      const applyPendingDueDateIfNeeded = async (baseSuccessMsg: string) => {
        if (!shouldUpdateDueDate || !activeDueDateContract?.pending[0] || !dueDatePreview) {
          onShowToast(baseSuccessMsg);
          return;
        }
        const res = await onUpdateInstallmentDueDate(
          activeDueDateContract.pending[0].id,
          dueDatePreview.firstIsoDate,
          dueDateScope
        );
        if (res.success) {
          onShowToast(
            `${baseSuccessMsg} ${
              res.updatedCount === 1
                ? '1 parcela pendente atualizada.'
                : `${res.updatedCount} parcelas pendentes atualizadas.`
            }`
          );
        } else {
          onShowToast(
            'Cadastro salvo, mas não foi possível atualizar o vencimento das parcelas.',
            'error'
          );
        }
      };

      if (editingClientRecord && !editingClientRecord.id.startsWith('legacy::')) {
        const ok = await onUpdateClient(editingClientRecord.id, payload);
        if (ok) {
          if (selectedClient === editingClientRecord.name) {
            setSelectedClient(cleanName);
          }
          await applyPendingDueDateIfNeeded('Cadastro do cliente atualizado!');
          setShowClientModal(false);
          setEditingClientRecord(null);
        } else {
          onShowToast('Não foi possível atualizar o cliente.', 'error');
        }
      } else {
        const created = await onAddClient(payload);
        if (created) {
          await applyPendingDueDateIfNeeded(
            editingClientRecord
              ? 'Cadastro do cliente salvo na carteira!'
              : 'Cliente cadastrado com sucesso!'
          );
          if (selectedClient && editingClientRecord?.name === selectedClient) {
            setSelectedClient(created.name);
          }
          setShowClientModal(false);
          setEditingClientRecord(null);
        } else {
          onShowToast('Não foi possível salvar o cliente.', 'error');
        }
      }
    } finally {
      setSavingClient(false);
    }
  };

  const startEditingCost = (sale: Sale, e?: MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedSaleId(sale.id);
    setEditingCostSaleId(sale.id);
    const current = Number(sale.costPrice) || 0;
    setEditingCostValue(current > 0 ? String(current) : '');
  };

  const cancelEditingCost = () => {
    setEditingCostSaleId(null);
    setEditingCostValue('');
  };

  const handleSaveCost = async (sale: Sale) => {
    const normalized = editingCostValue.replace(',', '.').trim();
    const parsed = normalized === '' ? 0 : Number(normalized);
    if (Number.isNaN(parsed) || parsed < 0) {
      onShowToast('Informe um valor válido maior ou igual a zero.', 'error');
      return;
    }

    setSavingCostSaleId(sale.id);
    try {
      const ok = await onUpdateSaleCost(sale.id, parsed);
      if (ok) {
        onShowToast(
          parsed > 0
            ? `Valor pago no aparelho (${money(parsed)}) adicionado ao card de investimento!`
            : 'Valor pago no aparelho zerado para este contrato.'
        );
        setEditingCostSaleId(null);
        setEditingCostValue('');
      } else {
        onShowToast('Não foi possível salvar o valor pago no aparelho.', 'error');
      }
    } finally {
      setSavingCostSaleId(null);
    }
  };

  const selectedClientRecord = selectedClient
    ? clients.find((c) => c.name.trim().toLowerCase() === selectedClient.trim().toLowerCase())
    : undefined;

  const openQuickIdfaceGenerator = () => {
    setQuickIdfaceMode(clients.length > 0 ? 'existing' : 'new');
    setQuickIdfaceSearch('');
    setQuickIdfaceSelectedClientId('');
    setQuickIdfaceName('');
    setQuickIdfaceCpf('');
    setQuickIdfacePhone('');
    setQuickIdfaceEmail('');
    setQuickIdfaceResult(null);
    setShowQuickIdfaceModal(true);
  };

  const handleGlobalIdfaceSync = async () => {
    setIdfaceGlobalSyncBusy(true);
    try {
      const res = await onSyncIdfaceClient(undefined, true);
      if (res.updatedClientsCount > 0 || res.updatedSalesCount > 0) {
        onShowToast(
          `IDface sincronizado: ${res.updatedClientsCount} cliente(s) atualizado(s)!`
        );
      } else {
        onShowToast('IDface sincronizado! Nenhuma alteração pendente encontrada.');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao sincronizar dados com o IDface.', 'error');
    } finally {
      setIdfaceGlobalSyncBusy(false);
    }
  };

  const handleTopGenerateIdfaceForSelected = async () => {
    if (!selectedClient) return;
    const effectiveClient: Client = selectedClientRecord || {
      id: `legacy::${selectedClient}`,
      name: selectedClient,
      phone: '',
      createdAt: new Date().toISOString(),
    };
    setIdfaceCadastroBusy(true);
    try {
      const res = await onGenerateIdfaceCadastro(effectiveClient);
      if (res.client.name !== selectedClient) {
        setSelectedClient(res.client.name);
      }
      if (res.link) {
        await copyTextToClipboard(res.link);
        setIdfaceCopiedKey('client');
        setTimeout(() => setIdfaceCopiedKey(null), 2500);
      }
      onShowToast('Link de pré-cadastro IDface gerado e copiado!');
    } catch (err: any) {
      onShowToast(err?.message || 'Não foi possível gerar o link IDface.', 'error');
    } finally {
      setIdfaceCadastroBusy(false);
    }
  };

  const handleTopSyncIdfaceForSelected = async () => {
    setIdfaceClientSyncBusy(true);
    try {
      const targetId =
        selectedClientRecord && !selectedClientRecord.id.startsWith('legacy::')
          ? selectedClientRecord.id
          : undefined;
      const res = await onSyncIdfaceClient(targetId, true);
      onShowToast(
        res.updatedClientsCount > 0
          ? 'Dados do cliente atualizados com o IDface!'
          : 'Cadastro já está sincronizado com o IDface.'
      );
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao sincronizar dados com o IDface.', 'error');
    } finally {
      setIdfaceClientSyncBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 animate-view-enter">
      {/* Header */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {selectedClient && (
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="w-10 h-10 border border-white/[0.12] rounded-xl grid place-items-center bg-[#121215] text-white hover:border-white/30 transition-colors shrink-0 cursor-pointer"
                aria-label="Voltar à lista de clientes"
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
                {selectedClient || 'Carteira de Clientes'}
              </h1>
              <p className="text-xs sm:text-[13px] text-zinc-300 mt-0.5 tabular-figure tabular-nums">
                {selectedClient
                  ? 'Ficha cadastral, aparelhos vinculados e histórico financeiro'
                  : `${clientsList.length} ${clientsList.length === 1 ? 'cliente cadastrado' : 'clientes cadastrados'}`}
              </p>
            </div>
          </div>

          {selectedClient ? (
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <button
                type="button"
                disabled={idfaceCadastroBusy || idfaceClientSyncBusy}
                onClick={handleTopGenerateIdfaceForSelected}
                className="h-10 sm:h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 flex-1 sm:flex-initial"
              >
                <Link2 size={15} strokeWidth={2.3} />
                <span>{idfaceCadastroBusy ? 'Gerando...' : 'Gerar Link IDface'}</span>
              </button>

              <button
                type="button"
                disabled={idfaceClientSyncBusy || idfaceCadastroBusy}
                onClick={handleTopSyncIdfaceForSelected}
                className="h-10 sm:h-11 px-4 rounded-xl bg-[#121215] hover:bg-white/[0.08] border border-white/[0.18] text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 flex-1 sm:flex-initial"
              >
                <RefreshCw size={14} className={idfaceClientSyncBusy ? 'animate-spin' : ''} />
                <span>{idfaceClientSyncBusy ? 'Sincronizando...' : 'Sincronizar IDface'}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <button
                type="button"
                onClick={openQuickIdfaceGenerator}
                className="h-10 sm:h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer flex-1 sm:flex-initial"
              >
                <Link2 size={15} strokeWidth={2.3} />
                <span>Gerar Link IDface</span>
              </button>

              <button
                type="button"
                disabled={idfaceGlobalSyncBusy}
                onClick={handleGlobalIdfaceSync}
                className="h-10 sm:h-11 px-4 rounded-xl bg-[#121215] hover:bg-white/[0.08] border border-white/[0.18] text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 flex-1 sm:flex-initial"
              >
                <RefreshCw size={14} className={idfaceGlobalSyncBusy ? 'animate-spin' : ''} />
                <span>{idfaceGlobalSyncBusy ? 'Sincronizando...' : 'Sincronizar IDface'}</span>
              </button>

              <button
                type="button"
                onClick={() => openClientFormModal(null)}
                className="h-10 sm:h-11 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.14] text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer w-full sm:w-auto"
              >
                <UserPlus size={15} strokeWidth={2.2} />
                <span>Cadastrar Cliente</span>
              </button>
            </div>
          )}
        </div>

        {/* Barra de busca rápida por Nome ou CPF */}
        {!selectedClient && (
          <div className="relative w-full">
            <Search
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              size={15}
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar cliente por Nome ou CPF..."
              className="h-11 w-full bg-[#121215] border border-white/[0.10] focus:border-white/30 rounded-xl pl-10 pr-4 text-xs sm:text-sm text-white placeholder:text-zinc-400 outline-none transition-colors"
            />
          </div>
        )}
      </div>

      {selectedClient ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Perfil do Cliente (4 colunas) */}
          {(() => {
            const clientRecord = clients.find(
              (c) => c.name.trim().toLowerCase() === selectedClient.trim().toLowerCase()
            );
            const clientSales = sales.filter(
              (s) =>
                (clientRecord && !clientRecord.id.startsWith('legacy::') && s.clientId === clientRecord.id) ||
                s.client === selectedClient
            );
            const pend = installments
              .filter((i) => i.client === selectedClient && i.status === 'Pendente')
              .reduce((acc, i) => acc + (Number(i.value) || 0), 0);
            const instPaid = installments
              .filter((i) => i.client === selectedClient && i.status === 'Pago')
              .reduce((acc, i) => acc + (Number(i.value) || 0), 0);
            const directPaid = clientSales
              .filter((s) => s.saleType === 'pix' || s.saleType === 'credit_card')
              .reduce((acc, s) => acc + (Number(s.total) || 0), 0);
            const paid = instPaid + directPaid;

            let clientOriginalInvested = 0;
            let clientRemainingInvested = 0;
            let clientRecoveredCapital = 0;
            clientSales.forEach((s) => {
              const sInsts = installments.filter((i) => i.saleId === s.id);
              const inv = calculateSaleInvestment(s, sInsts);
              clientOriginalInvested += inv.originalCost;
              clientRemainingInvested += inv.remainingInvested;
              clientRecoveredCapital += inv.recoveredCapital;
            });

            const linkedDevices = clientSales.map((s) => ({
              id: s.id,
              productName: s.productName,
              imei: s.productImei,
              date: s.date,
              total: s.total,
            }));

            return (
              <div className="lg:col-span-4 bg-[#121215] border border-white/[0.10] rounded-2xl p-5 sm:p-6 flex flex-col items-center text-center gap-4">
                <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-2xl bg-white/[0.08] border border-white/[0.14] text-white flex items-center justify-center text-2xl sm:text-3xl font-bold">
                  {selectedClient.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 w-full">
                  <h3 className="text-lg sm:text-xl font-bold text-white truncate">{selectedClient}</h3>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.12] text-[11px] font-medium text-zinc-200 mt-1.5">
                    Cadastro Ativo
                  </span>
                </div>

                {onStartNewSaleForClient && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartNewSaleForClient(
                        clientRecord || {
                          id: `legacy::${selectedClient}`,
                          name: selectedClient,
                          createdAt: new Date().toISOString(),
                          phone: '',
                        }
                      )
                    }
                    className="w-full h-10 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ShoppingBag size={14} strokeWidth={2.4} />
                    <span>Nova Venda para este Cliente</span>
                  </button>
                )}

                {/* Ficha Cadastral do Cliente */}
                <div className="w-full p-4 rounded-xl bg-[#09090B] border border-white/[0.10] text-left flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                      Dados Cadastrais
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          openClientFormModal(
                            clientRecord || {
                              id: `legacy::${selectedClient}`,
                              name: selectedClient,
                              createdAt: new Date().toISOString(),
                              phone: '',
                            }
                          )
                        }
                        className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white hover:text-[#09090B] border border-white/[0.12] text-zinc-100 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Pencil size={11} />
                        <span>Editar</span>
                      </button>
                      {clientRecord && !clientRecord.id.startsWith('legacy::') && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenConfirm(
                              'Excluir Cadastro de Cliente',
                              `Deseja remover "${clientRecord.name}" da lista de clientes cadastrados? As vendas já registradas permanecem no histórico.`,
                              async () => {
                                const ok = await onDeleteClientProfile(clientRecord.id);
                                if (ok) {
                                  onShowToast('Cadastro do cliente excluído.');
                                  setSelectedClient(null);
                                }
                              }
                            );
                          }}
                          className="h-7 w-7 rounded-lg bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.10] hover:border-red-500/30 text-zinc-300 hover:text-red-300 grid place-items-center transition-colors cursor-pointer"
                          title="Excluir Cadastro"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-zinc-300">
                      <CreditCard size={13} className="text-zinc-400 shrink-0" />
                      <span className="truncate tabular-nums">
                        CPF: <strong className="text-white">{clientRecord?.cpf || 'Não informado'}</strong>
                        {' · '}RG: <strong className="text-white">{clientRecord?.rg || 'Não informado'}</strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Phone size={13} className="text-zinc-400 shrink-0" />
                      <span className="truncate tabular-nums">
                        WhatsApp: <strong className="text-white">{clientRecord?.phone || 'Não informado'}</strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Mail size={13} className="text-zinc-400 shrink-0" />
                      <span className="truncate">
                        E-mail: <strong className="text-white">{clientRecord?.email || 'Não informado'}</strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-zinc-300">
                      <Wallet size={13} className="text-zinc-400 shrink-0" />
                      <span className="truncate tabular-nums">
                        Renda: <strong className="text-white">{clientRecord?.income || 'Não informada'}</strong>
                      </span>
                    </div>
                    <div className="flex items-start gap-2 text-zinc-300">
                      <MapPin size={13} className="text-zinc-400 shrink-0 mt-0.5" />
                      <span className="leading-relaxed break-words text-zinc-200">
                        {clientRecord?.address || 'Endereço não informado'}
                      </span>
                    </div>
                    {clientRecord?.notes && (
                      <p className="text-[11px] text-zinc-300 pt-1.5 border-t border-white/[0.08] leading-relaxed">
                        Obs: {clientRecord.notes}
                      </p>
                    )}
                  </div>
                </div>

                {/* IDface · Pré-Cadastro & Verificação */}
                {(() => {
                  const idfaceMeta = getIdfaceStatusMeta(clientRecord?.idfaceStatus, 'cadastro');
                  const cadastroBadgeClass =
                    idfaceMeta.tone === 'success'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : idfaceMeta.tone === 'warning'
                        ? 'bg-amber-500/15 text-amber-200 border-amber-500/30'
                        : idfaceMeta.tone === 'danger'
                          ? 'bg-red-500/15 text-red-300 border-red-500/30'
                          : 'bg-white/[0.05] text-zinc-300 border-white/[0.12]';
                  const effectiveClientForIdface: Client = clientRecord || {
                    id: `legacy::${selectedClient}`,
                    name: selectedClient,
                    phone: '',
                    createdAt: new Date().toISOString(),
                  };
                  const cadastroLink = clientRecord?.idfaceCadastroLink;
                  const whatsappPreCadUrl = cadastroLink
                    ? buildWhatsAppDirectUrl(
                        clientRecord?.phone,
                        `Olá ${selectedClient}! Para concluirmos seu pré-cadastro com segurança e verificação de documentos, acesse o link abaixo:\n\n${cadastroLink}`
                      )
                    : '';

                  return (
                    <div className="w-full p-4 rounded-xl bg-[#09090B] border border-white/[0.10] text-left flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                        <div>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 block">
                            IDface · Pré-Cadastro
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            Verificação cadastral (endereço e renda)
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border shrink-0 ${cadastroBadgeClass}`}
                        >
                          {idfaceMeta.label}
                        </span>
                      </div>

                      {cadastroLink && (
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              readOnly
                              value={cadastroLink}
                              className="w-full h-9 bg-[#121215] border border-white/[0.10] rounded-lg px-2.5 font-mono text-[11px] text-zinc-200 outline-none select-all"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await copyTextToClipboard(cadastroLink);
                                setIdfaceCopiedKey('client');
                                onShowToast('Link de pré-cadastro IDface copiado!');
                                setTimeout(() => setIdfaceCopiedKey(null), 2000);
                              }}
                              className="h-9 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-100 text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              {idfaceCopiedKey === 'client' ? (
                                <Check size={12} className="text-emerald-400" />
                              ) : (
                                <Copy size={12} />
                              )}
                              <span>{idfaceCopiedKey === 'client' ? 'Copiado' : 'Copiar'}</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <a
                              href={whatsappPreCadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <MessageCircle size={13} />
                              <span>WhatsApp</span>
                            </a>
                            <a
                              href={cadastroLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.12] text-zinc-200 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <ExternalLink size={12} />
                              <span>Abrir Link</span>
                            </a>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={idfaceCadastroBusy || idfaceClientSyncBusy}
                          onClick={async () => {
                            setIdfaceCadastroBusy(true);
                            try {
                              const res = await onGenerateIdfaceCadastro(effectiveClientForIdface);
                              if (res.client.name !== selectedClient) {
                                setSelectedClient(res.client.name);
                              }
                              if (res.link) {
                                await copyTextToClipboard(res.link);
                                setIdfaceCopiedKey('client');
                                setTimeout(() => setIdfaceCopiedKey(null), 2500);
                              }
                              onShowToast('Link de pré-cadastro IDface gerado e copiado!');
                            } catch (err: any) {
                              onShowToast(
                                err?.message || 'Não foi possível gerar o pré-cadastro no IDface.',
                                'error'
                              );
                            } finally {
                              setIdfaceCadastroBusy(false);
                            }
                          }}
                          className="flex-1 h-9 px-3 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Link2 size={12} />
                          <span>
                            {idfaceCadastroBusy
                              ? 'Gerando...'
                              : cadastroLink
                                ? 'Novo Link Pré-Cadastro'
                                : 'Gerar Link Pré-Cadastro'}
                          </span>
                        </button>

                        {clientRecord && !clientRecord.id.startsWith('legacy::') && (
                          <button
                            type="button"
                            disabled={idfaceClientSyncBusy || idfaceCadastroBusy}
                            onClick={async () => {
                              setIdfaceClientSyncBusy(true);
                              try {
                                const res = await onSyncIdfaceClient(clientRecord.id, true);
                                onShowToast(
                                  res.updatedClientsCount > 0
                                    ? 'Ficha do cliente sincronizada com o IDface!'
                                    : 'Nenhuma nova atualização do IDface para este cliente.'
                                );
                              } catch (err: any) {
                                onShowToast(
                                  err?.message || 'Erro ao sincronizar dados com o IDface.',
                                  'error'
                                );
                              } finally {
                                setIdfaceClientSyncBusy(false);
                              }
                            }}
                            className="h-9 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-100 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                            title="Sincronizar dados verificados do IDface"
                          >
                            <RefreshCw
                              size={12}
                              className={idfaceClientSyncBusy ? 'animate-spin' : ''}
                            />
                            <span>{idfaceClientSyncBusy ? 'Sincronizando...' : 'Sincronizar'}</span>
                          </button>
                        )}
                      </div>

                      {clientRecord?.idfaceUpdatedAt && (
                        <span className="text-[10px] text-zinc-500">
                          Última atualização IDface:{' '}
                          {new Date(clientRecord.idfaceUpdatedAt).toLocaleString('pt-BR')}
                        </span>
                      )}
                    </div>
                  );
                })()}

                {/* Documentação e Comprovantes (Anexo I dos Contratos) */}
                {(() => {
                  const attachedCount = getClientAttachmentCount(clientRecord);
                  return (
                    <div className="w-full p-4 rounded-xl bg-[#09090B] border border-white/[0.10] text-left flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                        <div>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 block">
                            Documentos (Anexo I)
                          </span>
                          <span className="text-[10px] text-zinc-400 tabular-nums">
                            {attachedCount}/3 anexos vinculados aos contratos
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            openClientFormModal(
                              clientRecord || {
                                id: `legacy::${selectedClient}`,
                                name: selectedClient,
                                createdAt: new Date().toISOString(),
                                phone: '',
                              }
                            )
                          }
                          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white hover:text-[#09090B] border border-white/[0.12] text-zinc-100 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                        >
                          <Upload size={11} />
                          <span>{attachedCount > 0 ? 'Gerenciar' : 'Anexar'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {CLIENT_ATTACHMENT_SLOTS.map((slot) => {
                          const imgSrc = clientRecord?.[slot.key];
                          return (
                            <div
                              key={slot.key}
                              className="rounded-lg bg-[#121215] border border-white/[0.08] p-1.5 flex flex-col gap-1.5"
                            >
                              {imgSrc ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewAttachment({ label: slot.label, src: imgSrc })}
                                  className="relative group aspect-[4/3] w-full rounded-md overflow-hidden bg-black/50 cursor-pointer"
                                  title={`Visualizar ${slot.label}`}
                                >
                                  <img
                                    src={imgSrc}
                                    alt={slot.label}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                  />
                                  <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                                    <Eye size={14} />
                                  </span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openClientFormModal(
                                      clientRecord || {
                                        id: `legacy::${selectedClient}`,
                                        name: selectedClient,
                                        createdAt: new Date().toISOString(),
                                        phone: '',
                                      }
                                    )
                                  }
                                  className="aspect-[4/3] w-full rounded-md border border-dashed border-white/[0.14] bg-white/[0.02] hover:bg-white/[0.05] flex flex-col items-center justify-center text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
                                >
                                  <Upload size={12} />
                                  <span className="text-[9px] mt-1 font-medium">Pendente</span>
                                </button>
                              )}
                              <div className="flex items-center justify-between gap-1 px-0.5">
                                <span className="text-[10px] font-medium text-zinc-300 truncate">
                                  {slot.shortLabel}
                                </span>
                                {imgSrc && <FileCheck2 size={10} className="text-white shrink-0" />}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Aparelhos & IMEIs Vinculados */}
                {linkedDevices.length > 0 && (
                  <div className="w-full p-4 rounded-xl bg-[#09090B] border border-white/[0.10] text-left flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                        Aparelhos &amp; IMEIs Vinculados
                      </span>
                      <span className="text-[11px] font-semibold text-zinc-300 tabular-nums">
                        {linkedDevices.length}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2">
                      {linkedDevices.map((dev) => (
                        <div
                          key={dev.id}
                          className="flex items-start justify-between gap-2 text-xs pb-2 last:pb-0 border-b last:border-b-0 border-white/[0.06]"
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <Smartphone size={13} className="text-zinc-400 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <strong className="text-white font-semibold block truncate">
                                {dev.productName}
                              </strong>
                              <span className="text-[11px] font-mono text-zinc-300 tabular-nums block">
                                {dev.imei ? `IMEI: ${dev.imei}` : 'IMEI não informado'}
                              </span>
                            </div>
                          </div>
                          <strong className="text-xs font-semibold text-white tabular-nums shrink-0">
                            {money(dev.total)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="w-full grid grid-cols-2 gap-2.5 pt-2 border-t border-white/[0.08]">
                  <div className="p-3 bg-[#09090B] border border-white/[0.10] rounded-xl">
                    <span className="text-[11px] font-medium text-zinc-300 block">Operações</span>
                    <strong className="text-lg font-bold text-white tabular-figure tabular-nums block mt-0.5">
                      {clientSales.length}
                    </strong>
                  </div>
                  <div className="p-3 bg-[#09090B] border border-white/[0.10] rounded-xl">
                    <span className="text-[11px] font-medium text-zinc-300 block">Liquidado</span>
                    <strong className="text-lg font-bold text-white tabular-figure tabular-nums block mt-0.5">
                      {money(paid)}
                    </strong>
                  </div>
                  <div className="col-span-2 p-3.5 bg-[#09090B] border border-white/[0.10] rounded-xl">
                    <span className="text-[11px] font-medium text-zinc-300 block">
                      Capital Investido em Aberto
                    </span>
                    <strong className="text-xl font-bold text-white tabular-figure tabular-nums block mt-1">
                      {money(clientRemainingInvested)}
                    </strong>
                    <span className="text-[11px] text-zinc-400 block mt-0.5 tabular-figure tabular-nums">
                      {clientRecoveredCapital > 0
                        ? `Abatido: ${money(clientRecoveredCapital)} de ${money(clientOriginalInvested)}`
                        : 'Abatimento automático conforme pagamentos'}
                    </span>
                  </div>
                  <div className="col-span-2 p-3.5 bg-[#09090B] border border-white/[0.10] rounded-xl">
                    <span className="text-[11px] font-medium text-zinc-300 block">Capital em Movimento</span>
                    <strong className="text-xl font-bold text-white tabular-figure tabular-nums block mt-1">
                      {money(paid + pend)}
                    </strong>
                    <span className="text-[11px] text-zinc-400 tabular-figure tabular-nums block mt-0.5">
                      Saldo pendente: {money(pend)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Contratos e Vendas do Cliente (8 colunas) */}
          <div className="lg:col-span-8 flex flex-col gap-3.5">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.10]">
              <div className="flex items-center gap-2">
                <History size={16} className="text-zinc-200" />
                <h3 className="text-sm sm:text-base font-semibold text-white">Histórico de Compras &amp; Contratos</h3>
              </div>
              <span className="text-xs font-medium text-zinc-300 tabular-figure tabular-nums">
                {(() => {
                  const count = sales.filter(
                    (s) =>
                      (selectedClientRecord &&
                        !selectedClientRecord.id.startsWith('legacy::') &&
                        s.clientId === selectedClientRecord.id) ||
                      s.client === selectedClient
                  ).length;
                  return `${count} ${count === 1 ? 'registro' : 'registros'}`;
                })()}
              </span>
            </div>

            {sales
              .filter(
                (s) =>
                  (selectedClientRecord &&
                    !selectedClientRecord.id.startsWith('legacy::') &&
                    s.clientId === selectedClientRecord.id) ||
                  s.client === selectedClient
              )
              .map((sale) => {
                const isExpanded = expandedSaleId === sale.id;
                const isReceiptSale = sale.saleType === 'pix' || sale.saleType === 'credit_card';
                const modalityBadge = getSaleModalityBadge(sale);
                const sigImg = sale.signatureImage || sale.signature?.signatureImage;
                const isSigned = Boolean(sigImg || sale.isSigned || sale.signature?.signed);
                const sInstallments = installments.filter((i) => i.saleId === sale.id);
                const paidCount = sInstallments.filter((i) => i.status === 'Pago').length;
                const invSummary = calculateSaleInvestment(sale, sInstallments);
                const currentCost = invSummary.originalCost;
                const saleExpectedReturn = sale.isInterestOnly
                  ? (Number(sale.total) || 0) +
                    sInstallments.reduce((acc, i) => acc + (Number(i.value) || 0), 0)
                  : Number(sale.total) || 0;
                const calculatedProfit = currentCost > 0 ? saleExpectedReturn - currentCost : 0;
                const isEditingCost = editingCostSaleId === sale.id;
                const isSavingCost = savingCostSaleId === sale.id;

                const paymentSummaryLabel =
                  sale.saleType === 'pix'
                    ? 'Pix / À Vista'
                    : sale.saleType === 'credit_card'
                      ? `${
                          Number(sale.downPayment) > 0 &&
                          (sale.cardFinancedAmount !== undefined || Number(sale.downPayment) < sale.total)
                            ? `Entrada ${money(sale.downPayment)} + `
                            : ''
                        }${sale.cardInstallments || sale.installmentsCount || 1}x de ${money(sale.cardInstallmentValue || sale.installmentValue || sale.total)} no cartão`
                      : `${paidCount}/${sale.installmentsCount} parcelas`;

                return (
                  <div
                    key={sale.id}
                    className={`bg-[#121215] border rounded-2xl overflow-hidden transition-colors ${
                      isExpanded ? 'border-white/30' : 'border-white/[0.10] hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedSaleId(isExpanded ? null : sale.id)}
                      className="w-full text-left p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                            isExpanded
                              ? 'bg-white text-[#09090B]'
                              : 'bg-white/[0.06] text-white border border-white/[0.10]'
                          }`}
                        >
                          {sale.productName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-sm sm:text-base font-semibold text-white truncate">{sale.productName}</h4>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${modalityBadge.className}`}
                            >
                              {modalityBadge.label}
                            </span>
                            {!isReceiptSale && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-300 bg-white/[0.04] px-2 py-0.5 rounded-md border border-white/[0.08]">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isSigned ? 'bg-emerald-400/80' : 'bg-zinc-400'
                                  }`}
                                />
                                {isSigned ? 'Assinado' : 'Pendente'}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-zinc-300 tabular-figure tabular-nums block mt-0.5">
                            {money(sale.total)} · {paymentSummaryLabel}
                            {sale.productImei ? ` · IMEI ${sale.productImei}` : ''}
                          </span>
                          <span className="text-[11px] font-medium text-zinc-400 tabular-figure tabular-nums block mt-0.5">
                            {currentCost > 0
                              ? invSummary.recoveredCapital > 0
                                ? `Pago no aparelho: ${money(currentCost)} · Restante: ${money(invSummary.remainingInvested)}`
                                : `Pago no aparelho: ${money(currentCost)}`
                              : 'Pago no aparelho: Não informado'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                            sale.status === 'Ativa'
                              ? 'bg-white/[0.04] border-white/[0.10] text-zinc-300'
                              : 'bg-white/[0.08] border-white/[0.16] text-white'
                          }`}
                        >
                          {sale.status === 'Ativa' ? 'Ativo' : 'Liquidado'}
                        </span>
                        <ChevronDown
                          size={17}
                          className={`text-zinc-300 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180 text-white' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-white/[0.10] p-4 sm:p-5 flex flex-col gap-4 bg-[#09090B] animate-view-enter">
                        {/* Resumo do Contrato / Venda */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="p-4 rounded-xl bg-[#121215] border border-white/[0.10]">
                            <span className="text-[11px] font-medium text-zinc-300 block">Identificação</span>
                            <strong className="text-sm text-white block mt-1">{sale.client}</strong>
                            {sale.clientAddress && (
                              <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{sale.clientAddress}</p>
                            )}
                            <span className="text-[11px] text-zinc-400 font-mono block mt-1.5">
                              #{sale.id.substring(0, 8).toUpperCase()}
                            </span>
                          </div>

                          <div className="p-4 rounded-xl bg-[#121215] border border-white/[0.10]">
                            <span className="text-[11px] font-medium text-zinc-300 block">Ativo Vinculado</span>
                            <div className="flex items-center gap-2 mt-1">
                              <ShoppingBag size={14} className="text-zinc-300 shrink-0" />
                              <strong className="text-sm text-white truncate">{sale.productName}</strong>
                            </div>
                            {sale.productImei && (
                              <span className="text-[11px] font-mono text-zinc-200 tabular-nums block mt-1">
                                IMEI: {sale.productImei}
                              </span>
                            )}
                            <span className="text-xs text-zinc-400 block mt-1">
                              {isReceiptSale
                                ? `Recibo emitido · Garantia: ${sale.warrantyText || '90 dias'}`
                                : isSigned
                                  ? 'Assinado eletronicamente'
                                  : 'Aguardando assinatura'}
                            </span>
                            {!isReceiptSale && isSigned && sigImg && (
                              <div className="mt-2.5 pt-2 border-t border-white/[0.08] flex items-center gap-2.5">
                                <div className="h-9 px-2 rounded-lg bg-white border border-zinc-200 flex items-center justify-center shrink-0">
                                  <img
                                    src={sigImg}
                                    alt={`Assinatura de ${sale.client}`}
                                    className="max-h-7 max-w-[100px] object-contain filter contrast-125"
                                  />
                                </div>
                                <span className="text-[11px] text-emerald-400 font-medium leading-tight">
                                  Assinatura registrada
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="p-4 rounded-xl bg-[#121215] border border-white/[0.08]">
                            <span className="text-[11px] font-medium text-zinc-400 block">Resumo Financeiro</span>
                            <div className="flex items-baseline justify-between gap-2 mt-1">
                              <strong className="text-base font-bold text-white tabular-figure">
                                {money(sale.total)}
                              </strong>
                              {currentCost > 0 && (
                                <span className="text-xs font-semibold tabular-figure text-zinc-300">
                                  {calculatedProfit >= 0 ? '+' : ''}
                                  {money(calculatedProfit)}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-zinc-400 tabular-figure block mt-1">
                              {sale.saleType === 'pix'
                                ? 'Pago via Pix / À Vista'
                                : sale.saleType === 'credit_card'
                                  ? `${
                                      Number(sale.downPayment) > 0 &&
                                      (sale.cardFinancedAmount !== undefined || Number(sale.downPayment) < sale.total)
                                        ? `Entrada ${money(sale.downPayment)} (${sale.cardDownPaymentMethod || 'Pix'}) + `
                                        : ''
                                    }Cartão ${sale.cardInstallments || sale.installmentsCount || 1}x de ${money(sale.cardInstallmentValue || sale.installmentValue || sale.total)}`
                                  : `${sale.installmentsCount}x de ${money(sale.installmentValue)}${sale.isInterestOnly ? ` (${sale.interestRate}% juros)` : ''}`}
                            </span>
                          </div>
                        </div>

                        {/* Valor Pago no Aparelho (Investimento) — Sempre editável mesmo em contratos assinados */}
                        <div className="p-4 rounded-xl bg-[#121215] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.1] text-zinc-200 flex items-center justify-center shrink-0 mt-0.5">
                              <Briefcase size={15} />
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-zinc-200 block">
                                Valor Pago no Aparelho (Investimento)
                              </span>
                              {!isEditingCost && (
                                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-0.5">
                                  <strong className="text-base font-bold text-white tabular-figure">
                                    {currentCost > 0 ? money(currentCost) : 'R$ 0,00'}
                                  </strong>
                                  <span className="text-[11px] text-zinc-400 tabular-figure">
                                    {currentCost > 0
                                      ? invSummary.recoveredCapital > 0
                                        ? `Em aberto: ${money(invSummary.remainingInvested)} · Abatido: ${money(invSummary.recoveredCapital)}`
                                        : `Lucro previsto: ${calculatedProfit >= 0 ? '+' : ''}${money(calculatedProfit)}`
                                      : 'Informe quanto pagou neste aparelho para entrar no card de investimento'}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {isEditingCost ? (
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
                              <div className="relative flex-1 sm:w-40">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-zinc-400 pointer-events-none">
                                  R$
                                </span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="0.01"
                                  min="0"
                                  autoFocus
                                  value={editingCostValue}
                                  onChange={(e) => setEditingCostValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveCost(sale);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      cancelEditingCost();
                                    }
                                  }}
                                  placeholder="0,00"
                                  className="fintech-input h-9 w-full pl-9 pr-3 text-sm font-bold text-white tabular-figure"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={isSavingCost}
                                onClick={() => handleSaveCost(sale)}
                                className="h-9 px-3.5 rounded-xl bg-white text-[#09090B] text-xs font-bold hover:bg-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                <Check size={14} />
                                <span>{isSavingCost ? 'Salvando...' : 'Salvar'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSavingCost}
                                onClick={cancelEditingCost}
                                className="h-9 w-9 rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:text-white grid place-items-center cursor-pointer shrink-0"
                                aria-label="Cancelar edição do valor pago"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => startEditingCost(sale, e)}
                              className="h-9 px-3.5 rounded-xl border border-white/[0.1] bg-white/[0.04] hover:bg-white text-zinc-200 hover:text-[#09090B] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto shrink-0"
                            >
                              <Pencil size={13} />
                              <span>{currentCost > 0 ? 'Editar Valor Pago' : 'Informar Valor Pago'}</span>
                            </button>
                          )}
                        </div>

                        {/* Barra de Ações */}
                        <div className="flex flex-wrap items-center gap-2">
                          {!isReceiptSale && sale.isInterestOnly && sale.status === 'Ativa' && (
                            <button
                              type="button"
                              onClick={() => {
                                const pending = sInstallments.find((i) => i.status === 'Pendente');
                                if (pending) {
                                  onOpenAmortize(pending);
                                } else {
                                  onShowToast('Não há parcelas pendentes para amortizar nesta venda.', 'error');
                                }
                              }}
                              className="h-9 px-3.5 rounded-xl border border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:bg-white hover:text-[#09090B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Minus size={13} />
                              <span>Amortizar</span>
                            </button>
                          )}

                          {!isReceiptSale && (
                            <button
                              type="button"
                              onClick={() => onOpenShareSignModal(sale)}
                              className="h-9 px-3.5 rounded-xl border border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:bg-white hover:text-[#09090B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <PenTool size={13} />
                              <span>Assinatura</span>
                            </button>
                          )}

                          {!isReceiptSale && isSigned && (
                            <button
                              type="button"
                              onClick={() => onOpenAuditModal(sale)}
                              className="h-9 px-3.5 rounded-xl border border-white/[0.12] bg-white/[0.06] text-zinc-200 hover:bg-white hover:text-[#09090B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <ShieldCheck size={13} />
                              <span>Auditoria</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onViewContract(sale)}
                            className="h-9 px-3.5 rounded-xl border border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:text-white hover:border-white/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <FileText size={13} />
                            <span>{isReceiptSale ? 'Recibo' : 'Contrato'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onDownloadContract(sale)}
                            className="h-9 px-3.5 rounded-xl border border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:text-white hover:border-white/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Download size={13} />
                            <span>PDF</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onEditSale(sale)}
                            className="h-9 px-3.5 rounded-xl border border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:text-white hover:border-white/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Pencil size={13} />
                            <span>Editar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteSale(sale)}
                            className="h-9 px-3.5 rounded-xl border border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-red-400 hover:border-red-500/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Trash2 size={13} />
                            <span>Excluir</span>
                          </button>
                        </div>

                        {/* IDface Contrato Digital */}
                        {!isReceiptSale &&
                          (() => {
                            const contractMeta = getIdfaceStatusMeta(sale.idfaceStatus, 'contrato');
                            const contractBadgeClass =
                              contractMeta.tone === 'success'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : contractMeta.tone === 'warning'
                                  ? 'bg-amber-500/15 text-amber-200 border-amber-500/30'
                                  : contractMeta.tone === 'danger'
                                    ? 'bg-red-500/15 text-red-300 border-red-500/30'
                                    : 'bg-white/[0.05] text-zinc-300 border-white/[0.12]';
                            const isBusyGen = idfaceSaleBusyId === sale.id;
                            const isBusySync = idfaceSaleSyncBusyId === sale.id;
                            const contractLink = sale.idfaceContratoLink;
                            const whatsappContractUrl = contractLink
                              ? buildWhatsAppDirectUrl(
                                  sale.clientPhone || selectedClientRecord?.phone,
                                  `Olá ${sale.client}! Seu contrato Nº CT-${sale.id.substring(0, 8).toUpperCase()} está pronto para assinatura eletrônica via IDface:\n\n${contractLink}`
                                )
                              : '';

                            return (
                              <div className="p-4 rounded-xl bg-[#121215] border border-white/[0.08] flex flex-col gap-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <span className="text-xs font-semibold text-zinc-200 block">
                                      Contrato Eletrônico IDface
                                    </span>
                                    <span className="text-[11px] text-zinc-400">
                                      {sale.idfaceContratoId
                                        ? `ID ${sale.idfaceContratoId}`
                                        : 'Envie o HTML limpo do contrato para assinatura sem envio automático de WhatsApp pela API'}
                                    </span>
                                  </div>
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${contractBadgeClass}`}
                                  >
                                    {contractMeta.label}
                                  </span>
                                </div>

                                {contractLink && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      readOnly
                                      value={contractLink}
                                      className="flex-1 min-w-[200px] h-9 bg-[#09090B] border border-white/[0.10] rounded-lg px-2.5 font-mono text-[11px] text-zinc-200 outline-none select-all"
                                    />
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await copyTextToClipboard(contractLink);
                                        setIdfaceCopiedKey(sale.id);
                                        onShowToast('Link do contrato IDface copiado!');
                                        setTimeout(() => setIdfaceCopiedKey(null), 2000);
                                      }}
                                      className="h-9 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-100 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                                    >
                                      {idfaceCopiedKey === sale.id ? (
                                        <Check size={12} className="text-emerald-400" />
                                      ) : (
                                        <Copy size={12} />
                                      )}
                                      <span>{idfaceCopiedKey === sale.id ? 'Copiado' : 'Copiar'}</span>
                                    </button>
                                    <a
                                      href={whatsappContractUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <MessageCircle size={12} />
                                      <span>WhatsApp</span>
                                    </a>
                                    <a
                                      href={contractLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-zinc-200 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <ExternalLink size={12} />
                                      <span>Abrir</span>
                                    </a>
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusyGen || isBusySync}
                                    onClick={async () => {
                                      setIdfaceSaleBusyId(sale.id);
                                      try {
                                        await onGenerateIdfaceContract(sale, selectedClientRecord);
                                        onShowToast('Contrato IDface gerado e salvo na venda!');
                                      } catch (err: any) {
                                        onShowToast(
                                          err?.message || 'Erro ao gerar contrato no IDface.',
                                          'error'
                                        );
                                      } finally {
                                        setIdfaceSaleBusyId(null);
                                      }
                                    }}
                                    className="h-9 px-3.5 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                  >
                                    <Link2 size={12} />
                                    <span>
                                      {isBusyGen
                                        ? 'Gerando...'
                                        : contractLink
                                          ? 'Gerar Novo Contrato IDface'
                                          : 'Gerar Contrato IDface'}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusySync || isBusyGen}
                                    onClick={async () => {
                                      setIdfaceSaleSyncBusyId(sale.id);
                                      try {
                                        const res = await onSyncIdfaceSale(sale.id, true);
                                        onShowToast(
                                          res.updatedSalesCount > 0
                                            ? 'Status do contrato sincronizado com o IDface!'
                                            : 'Contrato já está atualizado com o IDface.'
                                        );
                                      } catch (err: any) {
                                        onShowToast(
                                          err?.message || 'Erro ao sincronizar contrato IDface.',
                                          'error'
                                        );
                                      } finally {
                                        setIdfaceSaleSyncBusyId(null);
                                      }
                                    }}
                                    className="h-9 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-100 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                  >
                                    <RefreshCw size={12} className={isBusySync ? 'animate-spin' : ''} />
                                    <span>{isBusySync ? 'Sincronizando...' : 'Sincronizar Status'}</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })()}

                        {/* Parcelas (apenas para Crediário) */}
                        {!isReceiptSale && (
                          <div className="flex flex-col gap-3 pt-3 border-t border-white/[0.08]">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-xs font-semibold text-zinc-300">Parcelas do Contrato</h4>
                              <button
                                type="button"
                                onClick={() => onShareSaleTableWhatsApp(sale)}
                                className="h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <MessageCircle size={12} className="text-zinc-400" />
                                <span>Enviar Tabela</span>
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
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
                                      className="p-3 rounded-xl border border-white/[0.10] bg-[#121215] flex flex-col justify-between gap-2.5"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div>
                                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                                            <span>
                                              Parcela {inst.number}/{sale.installmentsCount}
                                            </span>
                                            {isPaid ? (
                                              <span className="text-white font-semibold">· Paga</span>
                                            ) : isOverdue ? (
                                              <span className="text-red-300 font-semibold">· Atrasada</span>
                                            ) : isDueToday ? (
                                              <span className="text-white font-semibold">· Hoje</span>
                                            ) : null}
                                          </span>
                                          <strong className="text-sm font-bold text-white tabular-figure tabular-nums block mt-0.5">
                                            {money(inst.value)}
                                          </strong>
                                          {isPaid ? (
                                            <span className="text-[11px] text-zinc-400 tabular-figure tabular-nums">
                                              {formatLocalDateBR(inst.dueDate)}
                                            </span>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => onEditDueDate(inst)}
                                              className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer tabular-figure tabular-nums"
                                              title="Alterar prazo de vencimento"
                                            >
                                              <span>{formatLocalDateBR(inst.dueDate)}</span>
                                              <Calendar size={11} className="text-zinc-400 shrink-0" />
                                            </button>
                                          )}
                                        </div>
                                        {isPaid ? (
                                          <Check size={13} className="text-zinc-200 shrink-0" />
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => onEditDueDate(inst)}
                                            className="w-7 h-7 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-300 hover:text-white grid place-items-center transition-colors cursor-pointer shrink-0"
                                            title="Alterar prazo de vencimento"
                                          >
                                            <Calendar size={12} />
                                          </button>
                                        )}
                                      </div>

                                      {isPaid ? (
                                        <button
                                          type="button"
                                          onClick={() => onViewReceipt(inst)}
                                          className="w-full h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-100 text-[11px] font-semibold cursor-pointer transition-colors"
                                        >
                                          Recibo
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
                                            className="h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-zinc-100 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors"
                                          >
                                            <MessageCircle size={11} className="text-zinc-300" />
                                            <span>Cobrar</span>
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="bg-[#121215] border border-white/[0.10] rounded-2xl p-12 sm:p-16 text-center flex flex-col items-center gap-3.5">
          <User size={36} className="text-zinc-400" />
          <h4 className="text-sm font-semibold text-white">Nenhum cliente localizado</h4>
          <p className="text-xs text-zinc-400 max-w-sm">
            Cadastre seus clientes aqui na aba Clientes para utilizá-los rapidamente nas novas vendas.
          </p>
          <button
            type="button"
            onClick={() => openClientFormModal(null)}
            className="h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer mt-1"
          >
            <UserPlus size={14} />
            <span>Cadastrar Primeiro Cliente</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {filteredClients.map((clientName) => {
            const clientRecord = clients.find(
              (c) => c.name.trim().toLowerCase() === clientName.trim().toLowerCase()
            );
            const hasIdface = Boolean(clientRecord?.idfaceCadastroId || clientRecord?.idfaceStatus);
            const idfaceMeta = hasIdface
              ? getIdfaceStatusMeta(clientRecord?.idfaceStatus, 'cadastro')
              : null;
            const listBadgeClass = idfaceMeta
              ? idfaceMeta.tone === 'success'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : idfaceMeta.tone === 'warning'
                  ? 'bg-amber-500/15 text-amber-200 border-amber-500/30'
                  : idfaceMeta.tone === 'danger'
                    ? 'bg-red-500/15 text-red-300 border-red-500/30'
                    : 'bg-white/[0.06] text-zinc-300 border-white/[0.12]'
              : '';

            return (
              <button
                key={clientRecord?.id || clientName}
                type="button"
                onClick={() => setSelectedClient(clientName)}
                className="bg-[#121215] border border-white/[0.10] rounded-xl group px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 hover:border-white/30 hover:bg-white/[0.02] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-white/[0.06] border border-white/[0.12] text-zinc-100 flex items-center justify-center text-xs font-bold shrink-0">
                    {clientName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <strong className="text-sm sm:text-[15px] font-semibold text-white truncate block">
                      {clientName}
                    </strong>
                    {clientRecord?.cpf && (
                      <span className="text-[11px] text-zinc-400 tabular-nums truncate block">
                        CPF: {clientRecord.cpf}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {idfaceMeta && (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${listBadgeClass}`}
                    >
                      {idfaceMeta.label}
                    </span>
                  )}
                  <ChevronRight
                    size={16}
                    className="text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Modal: Cadastrar / Editar Cliente (Exclusivo da aba Clientes) */}
      {showClientModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-20 sm:p-6">
            <div
              onClick={() => {
                if (!savingClient) {
                  setShowClientModal(false);
                  setEditingClientRecord(null);
                }
              }}
              className="fixed inset-0 bg-black/80"
            />
            <div className="relative z-10 w-full max-w-lg rounded-2xl bg-[#121215] border border-white/[0.12] p-5 sm:p-7 max-h-[85dvh] overflow-y-auto overscroll-contain custom-scrollbar shadow-[0_24px_60px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/[0.10]">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    {editingClientRecord ? 'Editar Cadastro do Cliente' : 'Cadastrar Novo Cliente'}
                  </h3>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    Cadastro centralizado para uso automático nas vendas e recibos/contratos
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingClient}
                  onClick={() => {
                    setShowClientModal(false);
                    setEditingClientRecord(null);
                  }}
                  className="w-9 h-9 rounded-lg bg-white/[0.06] border border-white/[0.10] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveClientForm} className="space-y-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">Nome Completo *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={200}
                    value={clientNameInput}
                    onChange={(e) => setClientNameInput(e.target.value)}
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
                      value={clientCpfInput}
                      onChange={(e) => setClientCpfInput(e.target.value)}
                      placeholder="000.000.000-00"
                      className="fintech-input"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">RG</label>
                    <input
                      type="text"
                      maxLength={40}
                      value={clientRgInput}
                      onChange={(e) => setClientRgInput(e.target.value)}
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
                      value={clientPhoneInput}
                      onChange={(e) => setClientPhoneInput(e.target.value)}
                      placeholder="(00) 00000-0000"
                      className="fintech-input"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">E-mail</label>
                    <input
                      type="email"
                      maxLength={320}
                      value={clientEmailInput}
                      onChange={(e) => setClientEmailInput(e.target.value)}
                      placeholder="cliente@email.com (Opcional)"
                      className="fintech-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Endereço Completo</label>
                    <input
                      type="text"
                      maxLength={400}
                      value={clientAddressInput}
                      onChange={(e) => setClientAddressInput(e.target.value)}
                      placeholder="Ex: Av. Paulista, 1000, Apto 12 - São Paulo / SP"
                      className="fintech-input"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Renda Mensal (Opcional)</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={clientIncomeInput}
                      onChange={(e) => setClientIncomeInput(e.target.value)}
                      placeholder="Ex: R$ 3.500,00"
                      className="fintech-input"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">Observações (Opcional)</label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={clientNotesInput}
                    onChange={(e) => setClientNotesInput(e.target.value)}
                    placeholder="Referências, preferências ou observações do cadastro..."
                    className="fintech-input min-h-[72px] py-2.5 resize-none"
                  />
                </div>

                {/* Comprovação e Documentos (Anexo I do Contrato) */}
                <div className="flex flex-col gap-2.5 pt-2 border-t border-white/[0.08]">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-white block">
                        Comprovação e Documentos (Anexo I do Contrato)
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Salvos no perfil para inclusão automática na Página 2 do PDF
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {CLIENT_ATTACHMENT_SLOTS.map((slot) => {
                      const imgSrc = clientAttachments[slot.key];
                      const isSlotLoading = uploadingSlot === slot.key;

                      return (
                        <div
                          key={slot.key}
                          className="rounded-xl bg-[#09090B] border border-white/[0.10] p-2.5 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-semibold text-zinc-200 truncate">
                              {slot.shortLabel}
                            </span>
                            {imgSrc ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-white">
                                <FileCheck2 size={11} />
                                <span>Anexado</span>
                              </span>
                            ) : (
                              <span className="text-[10px] text-zinc-500">Opcional</span>
                            )}
                          </div>

                          {imgSrc ? (
                            <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-black border border-white/[0.10]">
                              <img
                                src={imgSrc}
                                alt={slot.label}
                                className="w-full h-full object-contain"
                              />
                              <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/90 via-black/60 to-transparent flex items-center justify-between gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewAttachment({ label: slot.label, src: imgSrc })}
                                  className="h-6 px-2 rounded-md bg-white/15 hover:bg-white/25 text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye size={10} />
                                  <span>Ver</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setClientAttachments((prev) => ({
                                      ...prev,
                                      [slot.key]: undefined,
                                    }))
                                  }
                                  className="h-6 w-6 rounded-md bg-red-500/20 hover:bg-red-500/40 text-red-200 grid place-items-center cursor-pointer"
                                  title={`Remover ${slot.label}`}
                                >
                                  <Trash2 size={10} />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <label className="relative aspect-[4/3] w-full rounded-lg border border-dashed border-white/[0.16] bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/30 flex flex-col items-center justify-center gap-1.5 p-2 text-center cursor-pointer transition-colors">
                              <Upload size={15} className="text-zinc-300" />
                              <span className="text-[10px] font-medium text-zinc-300 leading-tight">
                                {isSlotLoading ? 'Otimizando...' : slot.label}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={isSlotLoading || savingClient}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  void handleUploadClientAttachment(slot.key, f);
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

                {/* Seção: Vencimento das Parcelas (somente para clientes com parcelas em aberto) */}
                {editingClientRecord && activeDueDateContract && (
                  <div className="flex flex-col gap-3 pt-3 border-t border-white/[0.10]">
                    <div className="rounded-xl bg-[#09090B] border border-white/[0.12] p-3.5 sm:p-4 flex flex-col gap-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/[0.12] text-zinc-200 flex items-center justify-center shrink-0 mt-0.5">
                            <Calendar size={15} />
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-white block">
                              Vencimento das Parcelas
                            </span>
                            <span className="text-[11px] text-zinc-400 leading-snug block mt-0.5">
                              {activeDueDateContract.pending.length}{' '}
                              {activeDueDateContract.pending.length === 1
                                ? 'parcela em aberto'
                                : 'parcelas em aberto'}
                              {activeDueDateContract.paidCount > 0 && (
                                <>
                                  {' · '}
                                  {activeDueDateContract.paidCount}{' '}
                                  {activeDueDateContract.paidCount === 1
                                    ? 'paga (protegida)'
                                    : 'pagas (protegidas)'}
                                </>
                              )}
                            </span>
                          </div>
                        </div>

                        <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={applyDueDateChange}
                            onChange={(e) => setApplyDueDateChange(e.target.checked)}
                            className="w-4 h-4 rounded accent-white cursor-pointer"
                          />
                          <span className="text-[11px] font-medium text-zinc-200">
                            Alterar
                          </span>
                        </label>
                      </div>

                      {editingClientOpenContracts.length > 1 && (
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[11px] font-medium text-zinc-300">
                            Contrato com parcelas em aberto
                          </label>
                          <select
                            value={activeDueDateContract.saleId}
                            onChange={(e) => {
                              const next = editingClientOpenContracts.find(
                                (c) => c.saleId === e.target.value
                              );
                              populateDueDateFromContract(next);
                              setApplyDueDateChange(true);
                            }}
                            className="fintech-input text-xs"
                          >
                            {editingClientOpenContracts.map((contract) => (
                              <option
                                key={contract.saleId || contract.pending[0].id}
                                value={contract.saleId}
                                className="bg-[#121215] text-white"
                              >
                                {contract.productName} — {contract.pending.length} em aberto (Próx.:{' '}
                                {formatLocalDateBR(contract.pending[0].dueDate)})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="rounded-lg bg-white/[0.03] border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-zinc-300 truncate">
                          Próxima pendente:{' '}
                          <strong className="text-white font-semibold">
                            {activeDueDateContract.pending[0].number}/
                            {activeDueDateContract.pending[0].total}
                          </strong>{' '}
                          · {money(activeDueDateContract.pending[0].value)}
                        </span>
                        <span className="text-zinc-200 font-medium shrink-0">
                          Atual: {formatLocalDateBR(activeDueDateContract.pending[0].dueDate)}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-medium text-zinc-300">
                            Dia (1–31)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            step={1}
                            inputMode="numeric"
                            value={dueDayInput}
                            onChange={(e) => {
                              setDueDayInput(e.target.value);
                              setApplyDueDateChange(true);
                            }}
                            placeholder="10"
                            className="fintech-input text-xs text-center font-semibold"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-medium text-zinc-300">
                            Mês inicial
                          </label>
                          <select
                            value={dueMonthInput}
                            onChange={(e) => {
                              setDueMonthInput(e.target.value);
                              setApplyDueDateChange(true);
                            }}
                            className="fintech-input text-xs"
                          >
                            {MONTH_NAMES_PT.map((m) => (
                              <option
                                key={m.value}
                                value={String(m.value)}
                                className="bg-[#121215] text-white"
                              >
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-medium text-zinc-300">
                            Ano inicial
                          </label>
                          <input
                            type="number"
                            min={2020}
                            max={2099}
                            step={1}
                            inputMode="numeric"
                            value={dueYearInput}
                            onChange={(e) => {
                              setDueYearInput(e.target.value);
                              setApplyDueDateChange(true);
                            }}
                            placeholder="2027"
                            className="fintech-input text-xs text-center font-semibold"
                          />
                        </div>
                      </div>

                      {/* Seletor com duas opções */}
                      <div className="grid grid-cols-1 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDueDateScope('single');
                            setApplyDueDateChange(true);
                          }}
                          className={`w-full text-left rounded-xl p-3 border transition-colors cursor-pointer flex items-start gap-2.5 ${
                            dueDateScope === 'single'
                              ? 'bg-white/[0.10] border-white/40 text-white'
                              : 'bg-white/[0.02] border-white/[0.10] text-zinc-300 hover:bg-white/[0.05]'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full border mt-0.5 shrink-0 flex items-center justify-center ${
                              dueDateScope === 'single'
                                ? 'border-white bg-white'
                                : 'border-zinc-500 bg-transparent'
                            }`}
                          >
                            {dueDateScope === 'single' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#09090B]" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <span className="text-xs font-semibold block leading-snug">
                              Alterar apenas a próxima parcela pendente
                            </span>
                            <span className="text-[11px] text-zinc-400 block mt-0.5">
                              Atualiza somente a parcela{' '}
                              {activeDueDateContract.pending[0].number}/
                              {activeDueDateContract.pending[0].total}.
                            </span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDueDateScope('following');
                            setApplyDueDateChange(true);
                          }}
                          className={`w-full text-left rounded-xl p-3 border transition-colors cursor-pointer flex items-start gap-2.5 ${
                            dueDateScope === 'following'
                              ? 'bg-white/[0.10] border-white/40 text-white'
                              : 'bg-white/[0.02] border-white/[0.10] text-zinc-300 hover:bg-white/[0.05]'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full border mt-0.5 shrink-0 flex items-center justify-center ${
                              dueDateScope === 'following'
                                ? 'border-white bg-white'
                                : 'border-zinc-500 bg-transparent'
                            }`}
                          >
                            {dueDateScope === 'following' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#09090B]" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <span className="text-xs font-semibold block leading-snug">
                              Recalcular esta e todas as próximas parcelas em aberto
                            </span>
                            <span className="text-[11px] text-zinc-400 block mt-0.5">
                              Mantém o novo dia nos meses seguintes (
                              {activeDueDateContract.pending.length}{' '}
                              {activeDueDateContract.pending.length === 1
                                ? 'parcela pendente'
                                : 'parcelas pendentes'}
                              ).
                            </span>
                          </div>
                        </button>
                      </div>

                      {/* Prévia das novas datas */}
                      {applyDueDateChange && dueDatePreview && (
                        <div className="rounded-lg bg-white/[0.04] border border-white/[0.12] px-3 py-2.5 flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-white">
                              Prévia ao salvar
                            </span>
                            <span className="text-[10px] text-zinc-300">
                              {dueDatePreview.totalCount}{' '}
                              {dueDatePreview.totalCount === 1 ? 'parcela' : 'parcelas'}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {dueDatePreview.items.slice(0, 4).map((item) => (
                              <span
                                key={item.id}
                                className="text-[10px] text-zinc-200 bg-[#121215] border border-white/[0.10] rounded-md px-2 py-0.5"
                              >
                                {item.number}/{item.total}: {item.brDate}
                              </span>
                            ))}
                            {dueDatePreview.items.length > 4 && (
                              <span className="text-[10px] text-zinc-400 px-1 py-0.5">
                                +{dueDatePreview.items.length - 4} em aberto
                              </span>
                            )}
                          </div>
                          {dueDatePreview.hasClampedDate && (
                            <span className="text-[10px] text-zinc-400">
                              Meses mais curtos são ajustados automaticamente para o último dia do mês.
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                        <ShieldCheck size={13} className="text-zinc-300 shrink-0" />
                        <span>
                          Parcelas já marcadas como <strong className="text-zinc-200 font-medium">Pagas</strong> nunca são alteradas.
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button
                    type="button"
                    disabled={savingClient || uploadingSlot !== null}
                    onClick={() => {
                      setShowClientModal(false);
                      setEditingClientRecord(null);
                    }}
                    className="h-11 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-zinc-200 font-semibold text-xs cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingClient || uploadingSlot !== null}
                    className="h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {savingClient
                      ? 'Salvando...'
                      : editingClientRecord
                        ? 'Salvar Cadastro'
                        : 'Cadastrar Cliente'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Visualização ampliada de documento anexado */}
      {previewAttachment &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-4"
            onClick={() => setPreviewAttachment(null)}
          >
            <div
              className="relative max-w-2xl w-full bg-[#121215] border border-white/[0.15] rounded-2xl p-4 flex flex-col gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.10]">
                <span className="text-xs font-bold uppercase tracking-wider text-white">
                  {previewAttachment.label}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="w-8 h-8 rounded-lg bg-white/[0.06] text-zinc-200 hover:text-white grid place-items-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="max-h-[75dvh] overflow-auto flex items-center justify-center bg-black rounded-xl p-2">
                <img
                  src={previewAttachment.src}
                  alt={previewAttachment.label}
                  className="max-h-[70dvh] w-auto object-contain rounded-lg"
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Rápido: Gerar Link IDface (Pré-Cadastro) */}
      {showQuickIdfaceModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-20 sm:p-6">
            <div
              onClick={() => {
                if (!quickIdfaceBusy) {
                  setShowQuickIdfaceModal(false);
                }
              }}
              className="fixed inset-0 bg-black/80"
            />
            <div className="relative z-10 w-full max-w-lg rounded-2xl bg-[#121215] border border-white/[0.12] p-5 sm:p-6 max-h-[85dvh] overflow-y-auto overscroll-contain custom-scrollbar shadow-[0_24px_60px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.10]">
                <div>
                  <h3 className="text-lg font-bold text-white">Gerar Link IDface (Pré-Cadastro)</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Crie e copie o link de verificação cadastral (endereço e renda) para enviar ao cliente
                  </p>
                </div>
                <button
                  type="button"
                  disabled={quickIdfaceBusy}
                  onClick={() => setShowQuickIdfaceModal(false)}
                  className="w-9 h-9 rounded-lg bg-white/[0.06] border border-white/[0.10] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X size={16} />
                </button>
              </div>

              {quickIdfaceResult ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#09090B] border border-emerald-500/30 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm font-bold text-white truncate">
                        {quickIdfaceResult.client.name}
                      </strong>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        Link copiado
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      O link já foi salvo na ficha do cliente e copiado para a área de transferência.
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        readOnly
                        value={quickIdfaceResult.link}
                        className="w-full h-10 bg-[#121215] border border-white/[0.10] rounded-lg px-3 font-mono text-[11px] text-zinc-100 outline-none select-all"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await copyTextToClipboard(quickIdfaceResult.link);
                          setIdfaceCopiedKey('quick');
                          onShowToast('Link IDface copiado!');
                          setTimeout(() => setIdfaceCopiedKey(null), 2000);
                        }}
                        className="h-10 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {idfaceCopiedKey === 'quick' ? (
                          <Check size={13} className="text-emerald-400" />
                        ) : (
                          <Copy size={13} />
                        )}
                        <span>{idfaceCopiedKey === 'quick' ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={buildWhatsAppDirectUrl(
                        quickIdfaceResult.client.phone,
                        `Olá ${quickIdfaceResult.client.name}! Para concluirmos seu pré-cadastro com segurança e verificação de documentos, acesse o link abaixo:\n\n${quickIdfaceResult.link}`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <MessageCircle size={15} />
                      <span>Enviar no WhatsApp</span>
                    </a>
                    <a
                      href={quickIdfaceResult.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-100 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <ExternalLink size={14} />
                      <span>Abrir Link</span>
                    </a>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickIdfaceModal(false);
                        setSelectedClient(quickIdfaceResult.client.name);
                      }}
                      className="h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-200 text-xs font-semibold cursor-pointer"
                    >
                      Abrir Ficha do Cliente
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQuickIdfaceModal(false)}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] text-xs font-bold cursor-pointer"
                    >
                      Concluir
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#09090B] border border-white/[0.10]">
                    <button
                      type="button"
                      onClick={() => setQuickIdfaceMode('existing')}
                      className={`h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        quickIdfaceMode === 'existing'
                          ? 'bg-white text-[#09090B]'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      Cliente Cadastrado
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickIdfaceMode('new')}
                      className={`h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        quickIdfaceMode === 'new'
                          ? 'bg-white text-[#09090B]'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      Novo Cliente Rápido
                    </button>
                  </div>

                  {quickIdfaceMode === 'existing' ? (
                    <div className="space-y-3">
                      <div className="relative">
                        <Search
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
                        />
                        <input
                          type="search"
                          value={quickIdfaceSearch}
                          onChange={(e) => setQuickIdfaceSearch(e.target.value)}
                          placeholder="Filtrar cliente por nome ou CPF..."
                          className="h-10 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none"
                        />
                      </div>

                      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                        {clientsList
                          .filter((name) => {
                            if (!quickIdfaceSearch.trim()) return true;
                            const q = quickIdfaceSearch.trim().toLowerCase();
                            const rec = clients.find(
                              (c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()
                            );
                            return (
                              name.toLowerCase().includes(q) ||
                              Boolean(rec?.cpf && rec.cpf.toLowerCase().includes(q))
                            );
                          })
                          .map((name) => {
                            const rec = clients.find(
                              (c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()
                            );
                            const rowId = rec?.id || `legacy::${name}`;
                            const isSelected = quickIdfaceSelectedClientId === rowId;
                            return (
                              <button
                                key={rowId}
                                type="button"
                                onClick={() => setQuickIdfaceSelectedClientId(rowId)}
                                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-white/[0.12] border-white/40 text-white'
                                    : 'bg-[#09090B] border-white/[0.08] text-zinc-200 hover:border-white/20'
                                }`}
                              >
                                <div className="min-w-0">
                                  <strong className="text-xs font-semibold block truncate">
                                    {name}
                                  </strong>
                                  <span className="text-[11px] text-zinc-400 block truncate">
                                    {rec?.cpf ? `CPF ${rec.cpf}` : 'Sem CPF'}{' '}
                                    {rec?.phone ? `• ${rec.phone}` : ''}
                                  </span>
                                </div>
                                {isSelected && <Check size={15} className="text-white shrink-0" />}
                              </button>
                            );
                          })}
                        {clientsList.length === 0 && (
                          <p className="text-xs text-zinc-400 text-center py-6">
                            Nenhum cliente na carteira ainda. Use &quot;Novo Cliente Rápido&quot; acima.
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={quickIdfaceBusy || !quickIdfaceSelectedClientId}
                        onClick={async () => {
                          const selectedName = quickIdfaceSelectedClientId.startsWith('legacy::')
                            ? quickIdfaceSelectedClientId.slice('legacy::'.length)
                            : clients.find((c) => c.id === quickIdfaceSelectedClientId)?.name || '';
                          const targetClient: Client = clients.find(
                            (c) => c.id === quickIdfaceSelectedClientId
                          ) || {
                            id: quickIdfaceSelectedClientId,
                            name: selectedName,
                            phone: '',
                            createdAt: new Date().toISOString(),
                          };
                          setQuickIdfaceBusy(true);
                          try {
                            const res = await onGenerateIdfaceCadastro(targetClient);
                            if (res.link) {
                              await copyTextToClipboard(res.link);
                            }
                            setQuickIdfaceResult({
                              client: res.client,
                              link: res.link,
                              status: res.status,
                            });
                            onShowToast('Link de pré-cadastro IDface gerado e copiado!');
                          } catch (err: any) {
                            onShowToast(
                              err?.message || 'Erro ao gerar link de pré-cadastro no IDface.',
                              'error'
                            );
                          } finally {
                            setQuickIdfaceBusy(false);
                          }
                        }}
                        className="w-full h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Link2 size={14} />
                        <span>
                          {quickIdfaceBusy ? 'Gerando e Copiando...' : 'Gerar e Copiar Link IDface'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const cleanName = quickIdfaceName.trim();
                        if (!cleanName) {
                          onShowToast('Informe o nome completo do cliente.', 'error');
                          return;
                        }
                        setQuickIdfaceBusy(true);
                        try {
                          const existingByName = clients.find(
                            (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
                          );
                          let targetClient = existingByName;
                          if (!targetClient) {
                            const created = await onAddClient({
                              name: cleanName,
                              cpf: quickIdfaceCpf.trim() || undefined,
                              phone: quickIdfacePhone.trim(),
                              email: quickIdfaceEmail.trim() || undefined,
                            });
                            if (!created) {
                              onShowToast('Não foi possível criar o cliente.', 'error');
                              return;
                            }
                            targetClient = created;
                          }
                          const res = await onGenerateIdfaceCadastro(targetClient);
                          if (res.link) {
                            await copyTextToClipboard(res.link);
                          }
                          setQuickIdfaceResult({
                            client: res.client,
                            link: res.link,
                            status: res.status,
                          });
                          onShowToast('Cliente salvo e link IDface gerado e copiado!');
                        } catch (err: any) {
                          onShowToast(
                            err?.message || 'Erro ao gerar pré-cadastro IDface.',
                            'error'
                          );
                        } finally {
                          setQuickIdfaceBusy(false);
                        }
                      }}
                      className="space-y-3"
                    >
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-zinc-300">Nome Completo *</label>
                        <input
                          type="text"
                          required
                          value={quickIdfaceName}
                          onChange={(e) => setQuickIdfaceName(e.target.value)}
                          placeholder="Ex: Maria Oliveira"
                          className="fintech-input"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-medium text-zinc-300">CPF</label>
                          <input
                            type="text"
                            value={quickIdfaceCpf}
                            onChange={(e) => setQuickIdfaceCpf(e.target.value)}
                            placeholder="000.000.000-00"
                            className="fintech-input"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-medium text-zinc-300">WhatsApp / Telefone</label>
                          <input
                            type="text"
                            value={quickIdfacePhone}
                            onChange={(e) => setQuickIdfacePhone(e.target.value)}
                            placeholder="(00) 00000-0000"
                            className="fintech-input"
                          />
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-zinc-300">E-mail</label>
                        <input
                          type="email"
                          value={quickIdfaceEmail}
                          onChange={(e) => setQuickIdfaceEmail(e.target.value)}
                          placeholder="cliente@email.com"
                          className="fintech-input"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={quickIdfaceBusy}
                        className="w-full h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 mt-1"
                      >
                        <Link2 size={14} />
                        <span>
                          {quickIdfaceBusy
                            ? 'Salvando e Gerando...'
                            : 'Cadastrar e Copiar Link IDface'}
                        </span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
