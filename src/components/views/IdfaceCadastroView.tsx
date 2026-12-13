import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { Client, Settings } from '../../types';
import {
  buildWhatsAppDirectUrl,
  copyTextToClipboard,
  createIdfaceCadastro,
  getIdfaceStatusMeta,
  isIdfaceCadastroConcluded,
  syncIdfaceUpdates,
  type IdfaceConfigStatus,
} from '../../lib/idfaceClient';

interface IdfaceCadastroViewProps {
  clients: Client[];
  settings: Settings;
  onUpdateSettings: (next: Settings) => Promise<void> | void;
  onAddClient: (c: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Client | null>;
  onGenerateIdfaceCadastro: (client: Client) => Promise<{
    client: Client;
    cadastroId: string;
    link: string;
    status: string;
  }>;
  onSyncIdface: (
    clientId?: string,
    forceRefresh?: boolean
  ) => Promise<{ updatedClientsCount: number; updatedSalesCount: number }>;
  onOpenClientProfile: (clientName: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

type CadastroFilter = 'all' | 'verified' | 'pending' | 'unsent';
type AnalyticsPeriod = 7 | 30 | 90;

export function IdfaceCadastroView({
  clients,
  settings,
  onUpdateSettings,
  onAddClient,
  onGenerateIdfaceCadastro,
  onSyncIdface,
  onOpenClientProfile,
  onShowToast,
}: IdfaceCadastroViewProps) {
  const listSectionRef = useRef<HTMLElement | null>(null);

  const [periodDays, setPeriodDays] = useState<AnalyticsPeriod>(30);
  const [showNewLinkModal, setShowNewLinkModal] = useState(false);
  const [showStoreLinkModal, setShowStoreLinkModal] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);

  const [mode, setMode] = useState<'existing' | 'new'>(clients.length > 0 ? 'existing' : 'new');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [newName, setNewName] = useState('');
  const [newCpf, setNewCpf] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [syncingClientId, setSyncingClientId] = useState<string | null>(null);
  const [generatingRowId, setGeneratingRowId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<CadastroFilter>('all');

  const [latestGenerated, setLatestGenerated] = useState<{
    client: Client;
    link: string;
    status: string;
  } | null>(null);

  const [storeLinkInput, setStoreLinkInput] = useState(settings.idfaceStoreLink || '');
  const [isGeneratingStoreLink, setIsGeneratingStoreLink] = useState(false);
  const [isSavingStoreLink, setIsSavingStoreLink] = useState(false);

  const [configStatus, setConfigStatus] = useState<IdfaceConfigStatus | null>(null);
  const [isCheckingConfig, setIsCheckingConfig] = useState(false);

  const webhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/idface/webhook` : '/api/idface/webhook';

  const realClients = useMemo(
    () =>
      [...clients]
        .filter((c) => c.name && c.name.trim())
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [clients]
  );

  const analytics = useMemo(() => {
    const cutoffMs = Date.now() - periodDays * 24 * 60 * 60 * 1000;
    const linkedInPeriod = realClients.filter((c) => {
      if (!c.idfaceCadastroId && !c.idfaceCadastroLink) return false;
      const rawDate = c.idfaceUpdatedAt || c.updatedAt || c.createdAt;
      const ts = rawDate ? Date.parse(rawDate) : NaN;
      return !Number.isFinite(ts) || ts >= cutoffMs;
    });

    const linksCreated = linkedInPeriod.length;
    const concludedList = linkedInPeriod.filter((c) => isIdfaceCadastroConcluded(c.idfaceStatus));
    const concludedCount = concludedList.length;
    const completionPct = linksCreated > 0 ? Math.round((concludedCount / linksCreated) * 100) : 0;

    const inProgressCount = linkedInPeriod.filter((c) => {
      if (isIdfaceCadastroConcluded(c.idfaceStatus)) return false;
      const s = String(c.idfaceStatus || '').toLowerCase();
      return s !== 'recusado' && s !== 'rejeitado' && s !== 'cancelado';
    }).length;

    const scores = concludedList
      .map((c) => c.idfaceFaceScore)
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    const avgFaceScore =
      scores.length > 0 ? `${Math.round(scores.reduce((acc, v) => acc + v, 0) / scores.length)}%` : '—';

    return {
      linksCreated,
      concludedCount,
      completionPct,
      inProgressCount,
      avgFaceScore,
      hasScores: scores.length > 0,
    };
  }, [realClients, periodDays]);

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return realClients.filter((c) => {
      const isVerified = isIdfaceCadastroConcluded(c.idfaceStatus);
      const hasSent = Boolean(c.idfaceCadastroId || c.idfaceCadastroLink);
      if (statusFilter === 'verified' && !isVerified) return false;
      if (statusFilter === 'pending' && (isVerified || !hasSent)) return false;
      if (statusFilter === 'unsent' && hasSent) return false;

      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        Boolean(c.cpf && c.cpf.toLowerCase().includes(q)) ||
        Boolean(c.phone && c.phone.toLowerCase().includes(q))
      );
    });
  }, [realClients, searchTerm, statusFilter]);

  const handleSyncAll = async () => {
    setIsSyncingAll(true);
    try {
      const res = await onSyncIdface(undefined, true);
      onShowToast(
        res.updatedClientsCount > 0
          ? `${res.updatedClientsCount} cadastro(s) atualizado(s) com o IDface!`
          : 'Cadastros sincronizados com o IDface.'
      );
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao sincronizar cadastros no IDface.', 'error');
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleOpenConfigModal = async () => {
    setStoreLinkInput(settings.idfaceStoreLink || '');
    setShowConfigModal(true);
    setIsCheckingConfig(true);
    try {
      const res = await syncIdfaceUpdates({ forceRefresh: false });
      if (res.configStatus) {
        setConfigStatus(res.configStatus);
      }
    } catch {
      // Non-fatal while checking status
    } finally {
      setIsCheckingConfig(false);
    }
  };

  const handleOpenStoreLinkModal = () => {
    setStoreLinkInput(settings.idfaceStoreLink || '');
    setShowStoreLinkModal(true);
  };

  const handleGenerateExisting = async (client: Client) => {
    setGeneratingRowId(client.id);
    setIsGenerating(true);
    try {
      const res = await onGenerateIdfaceCadastro(client);
      if (res.link) {
        await copyTextToClipboard(res.link);
        setCopiedId(res.client.id);
        setTimeout(() => setCopiedId(null), 2500);
      }
      setLatestGenerated({ client: res.client, link: res.link, status: res.status });
      onShowToast('Link de pré-cadastro IDface gerado e copiado!');
    } catch (err: any) {
      onShowToast(err?.message || 'Não foi possível gerar o link IDface.', 'error');
    } finally {
      setGeneratingRowId(null);
      setIsGenerating(false);
    }
  };

  const handleGenerateNew = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      onShowToast('Informe o nome completo do cliente.', 'error');
      return;
    }
    setIsGenerating(true);
    try {
      const existingByName = realClients.find(
        (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      let target = existingByName;
      if (!target) {
        const created = await onAddClient({
          name: cleanName,
          cpf: newCpf.trim() || undefined,
          phone: newPhone.trim(),
          email: newEmail.trim() || undefined,
        });
        if (!created) {
          onShowToast('Não foi possível cadastrar o cliente.', 'error');
          return;
        }
        target = created;
      }
      const res = await onGenerateIdfaceCadastro(target);
      if (res.link) {
        await copyTextToClipboard(res.link);
        setCopiedId(res.client.id);
        setTimeout(() => setCopiedId(null), 2500);
      }
      setLatestGenerated({ client: res.client, link: res.link, status: res.status });
      setNewName('');
      setNewCpf('');
      setNewPhone('');
      setNewEmail('');
      onShowToast('Cliente salvo e link IDface gerado e copiado!');
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao criar pré-cadastro no IDface.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveStoreLink = async (linkToSave: string) => {
    const trimmed = linkToSave.trim();
    setIsSavingStoreLink(true);
    try {
      await onUpdateSettings({
        ...settings,
        idfaceStoreLink: trimmed || undefined,
      });
      setStoreLinkInput(trimmed);
      onShowToast(trimmed ? 'Link fixo da loja salvo!' : 'Link fixo removido.');
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao salvar link fixo da loja.', 'error');
    } finally {
      setIsSavingStoreLink(false);
    }
  };

  const handleGenerateStoreFixedLink = async () => {
    setIsGeneratingStoreLink(true);
    try {
      const storeName = (settings.companyName || 'Nexus Commerce').trim();
      const apiRes = await createIdfaceCadastro({
        id: `loja_${Date.now()}`,
        nome: `Pré-Cadastro ${storeName}`,
      });
      if (apiRes.link) {
        setStoreLinkInput(apiRes.link);
        await onUpdateSettings({
          ...settings,
          idfaceStoreLink: apiRes.link,
        });
        await copyTextToClipboard(apiRes.link);
        onShowToast('Link da loja gerado no IDface e copiado!');
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao gerar link da loja no IDface.', 'error');
    } finally {
      setIsGeneratingStoreLink(false);
    }
  };

  const scrollToPreviousList = () => {
    listSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex flex-col gap-5 animate-view-enter">
      {/* Barra Superior de Ações — igual ao layout de referência */}
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-between gap-2.5">
          <div className="col-span-2 grid grid-cols-2 sm:flex items-center gap-2.5">
            <button
              type="button"
              onClick={scrollToPreviousList}
              className="h-10 px-3.5 rounded-xl bg-transparent hover:bg-white/[0.04] text-zinc-200 text-xs sm:text-[13px] font-medium flex items-center justify-center sm:justify-start gap-2 transition-colors cursor-pointer"
            >
              <Users size={15} className="text-zinc-400 shrink-0" />
              <span className="truncate">Cadastros anteriores</span>
            </button>

            <button
              type="button"
              onClick={() => void handleOpenConfigModal()}
              className="h-10 px-3.5 rounded-xl bg-transparent hover:bg-white/[0.04] text-zinc-200 text-xs sm:text-[13px] font-medium flex items-center justify-center sm:justify-start gap-2 transition-colors cursor-pointer"
            >
              <SettingsIcon size={15} className="text-zinc-400 shrink-0" />
              <span>Configurar</span>
            </button>
          </div>

          <div className="col-span-2 grid grid-cols-2 sm:flex items-center gap-2.5 sm:ml-auto">
            <button
              type="button"
              onClick={handleOpenStoreLinkModal}
              className="h-11 px-3.5 rounded-xl bg-transparent hover:bg-white/[0.05] text-zinc-200 text-xs sm:text-[13px] font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <QrCode size={15} className="text-zinc-400 shrink-0" />
              <span className="truncate">Link fixo da loja</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode(realClients.length > 0 ? 'existing' : 'new');
                setShowNewLinkModal(true);
              }}
              className="h-11 px-4 rounded-xl bg-[#12161F] hover:bg-[#19202D] border border-white/[0.12] text-white text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
            >
              <Plus size={15} className="text-zinc-300 shrink-0" />
              <span className="truncate">Novo link de cadastro</span>
            </button>
          </div>
        </div>
      </div>

      {/* Cartão Principal Branco IDface | Analytics (Visão geral) */}
      <section className="rounded-3xl bg-white text-zinc-950 border border-zinc-200/90 shadow-2xl overflow-hidden">
        {/* Cabeçalho do Cartão IDface | Analytics */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-7 h-7 rounded-lg bg-zinc-950 text-white text-[10px] font-black tracking-tighter flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              ID
            </span>
            <span className="text-sm font-bold tracking-tight text-zinc-950">IDface</span>
            <span className="h-4 w-[1px] bg-zinc-300 mx-0.5" aria-hidden="true" />
            <span className="text-sm font-medium text-zinc-700 truncate">Analytics</span>
          </div>

          <button
            type="button"
            disabled={isSyncingAll}
            onClick={handleSyncAll}
            className="h-9 px-3 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw size={13} className={isSyncingAll ? 'animate-spin' : ''} />
            <span>{isSyncingAll ? 'Sincronizando...' : 'Sincronizar'}</span>
          </button>
        </div>

        {/* Conteúdo Visão Geral */}
        <div className="p-5 sm:p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Visão geral</h1>
            <p className="text-[13px] sm:text-sm text-zinc-500 mt-1.5 leading-relaxed max-w-2xl">
              Como andam os pré-cadastros dos seus clientes: quantos chegam ao fim, onde param e o
              que mais pede atenção.
            </p>
          </div>

          {/* Seletor de Período 7 dias | 30 dias | 90 dias */}
          <div className="inline-flex items-center p-1 rounded-xl border border-zinc-200 bg-white shadow-xs">
            {([7, 30, 90] as const).map((days) => {
              const active = periodDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setPeriodDays(days)}
                  className={`h-9 px-3.5 rounded-lg text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  {days} dias
                </button>
              );
            })}
          </div>

          {/* Grade 2x2 de KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between min-h-[126px]">
              <span className="text-xs sm:text-[13px] font-medium text-zinc-600">
                Links criados
              </span>
              <strong className="text-3xl font-extrabold text-zinc-950 tabular-nums my-1.5">
                {analytics.linksCreated}
              </strong>
              <span className="text-xs text-zinc-500">nos últimos {periodDays} dias</span>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between min-h-[126px]">
              <span className="text-xs sm:text-[13px] font-medium text-zinc-600 leading-snug">
                Cadastros concluídos
              </span>
              <strong className="text-3xl font-extrabold text-zinc-950 tabular-nums my-1.5">
                {analytics.concludedCount}
              </strong>
              <span className="text-xs text-zinc-500 tabular-nums">
                {analytics.completionPct}% dos links criados
              </span>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between min-h-[126px]">
              <span className="text-xs sm:text-[13px] font-medium text-zinc-600">
                Em andamento
              </span>
              <strong className="text-3xl font-extrabold text-zinc-950 tabular-nums my-1.5">
                {analytics.inProgressCount}
              </strong>
              <span className="text-xs text-zinc-500">links abertos, ainda no prazo</span>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between min-h-[126px]">
              <span className="text-xs sm:text-[13px] font-medium text-zinc-600 leading-snug">
                Nota média do rosto
              </span>
              <strong className="text-3xl font-extrabold text-zinc-950 tabular-nums my-1.5">
                {analytics.avgFaceScore}
              </strong>
              <span className="text-xs text-zinc-500 leading-snug">
                {analytics.concludedCount === 0
                  ? 'sem cadastros concluídos'
                  : analytics.hasScores
                    ? 'média biométrica IDface'
                    : 'sem nota biométrica'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Seção: Cadastros anteriores (Lista pesquisável & Ações rápidas) */}
      <section
        ref={listSectionRef}
        className="bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col"
      >
        <div className="p-4 sm:p-5 border-b border-white/[0.08] flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Cadastros anteriores</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Acompanhe o status, envie o link pelo WhatsApp ou puxe os dados atualizados.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#09090B] rounded-xl border border-white/[0.08] overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'verified', label: 'Verificados' },
                  { id: 'pending', label: 'Pendentes' },
                  { id: 'unsent', label: 'Não Enviados' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#09090B]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search
              size={14}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar cliente por nome, CPF ou telefone..."
              className="h-10 w-full bg-[#09090B] border border-white/[0.08] focus:border-white/25 rounded-xl pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none"
            />
          </div>
        </div>

        {filteredClients.length === 0 ? (
          <div className="p-10 text-center flex flex-col items-center gap-2">
            <UserCheck size={28} className="text-zinc-500" />
            <p className="text-sm font-medium text-zinc-200">Nenhum cliente encontrado</p>
            <p className="text-xs text-zinc-500">
              Ajuste o filtro ou clique em “Novo link de cadastro” acima.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filteredClients.map((client) => {
              const meta = getIdfaceStatusMeta(client.idfaceStatus, 'cadastro');
              const statusColorClass =
                meta.tone === 'success'
                  ? 'text-emerald-400'
                  : meta.tone === 'warning'
                    ? 'text-amber-300'
                    : meta.tone === 'danger'
                      ? 'text-red-400'
                      : 'text-zinc-400';
              const isBusyGen = generatingRowId === client.id;
              const isBusySync = syncingClientId === client.id;
              const hasLink = Boolean(client.idfaceCadastroLink);
              const whatsappUrl = hasLink
                ? buildWhatsAppDirectUrl(
                    client.phone,
                    `Olá ${client.name}! Segue o link para finalizar seu pré-cadastro com segurança:\n\n${client.idfaceCadastroLink}`
                  )
                : '';

              return (
                <div
                  key={client.id}
                  className="p-4 hover:bg-white/[0.02] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onOpenClientProfile(client.name)}
                        className="text-sm font-semibold text-white hover:underline text-left truncate cursor-pointer flex items-center gap-1"
                      >
                        <span className="truncate">{client.name}</span>
                        <ArrowUpRight size={13} className="text-zinc-500 shrink-0" />
                      </button>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className={`text-xs font-medium ${statusColorClass}`}>
                        {meta.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-1 tabular-nums">
                      <span>{client.cpf ? `CPF ${client.cpf}` : 'CPF pendente'}</span>
                      {client.phone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{client.phone}</span>
                        </>
                      )}
                      {client.income && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-zinc-300">Renda: {client.income}</span>
                        </>
                      )}
                      {typeof client.idfaceFaceScore === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400">Rosto: {client.idfaceFaceScore}%</span>
                        </>
                      )}
                    </div>
                    {client.address && (
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">{client.address}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusyGen}
                      onClick={() => void handleGenerateExisting(client)}
                      className="h-9 px-3 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Link2 size={12} />
                      <span>{isBusyGen ? 'Gerando...' : hasLink ? 'Novo Link' : 'Gerar Link'}</span>
                    </button>

                    {hasLink && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await copyTextToClipboard(client.idfaceCadastroLink!);
                            setCopiedId(client.id);
                            onShowToast('Link copiado!');
                            setTimeout(() => setCopiedId(null), 2000);
                          }}
                          className="h-9 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-100 text-xs font-medium flex items-center gap-1 cursor-pointer"
                          title="Copiar link IDface"
                        >
                          {copiedId === client.id ? (
                            <Check size={12} className="text-emerald-400" />
                          ) : (
                            <Copy size={12} />
                          )}
                          <span>Copiar</span>
                        </button>

                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-9 px-2.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          title="Enviar pelo WhatsApp"
                        >
                          <MessageCircle size={12} />
                          <span>WhatsApp</span>
                        </a>
                      </>
                    )}

                    {!client.id.startsWith('legacy::') && (
                      <button
                        type="button"
                        disabled={isBusySync}
                        onClick={async () => {
                          setSyncingClientId(client.id);
                          try {
                            const res = await onSyncIdface(client.id, true);
                            onShowToast(
                              res.updatedClientsCount > 0
                                ? 'Dados do cliente atualizados!'
                                : 'Cadastro sincronizado.'
                            );
                          } catch (err: any) {
                            onShowToast(err?.message || 'Erro ao sincronizar.', 'error');
                          } finally {
                            setSyncingClientId(null);
                          }
                        }}
                        className="h-9 w-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-zinc-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
                        title="Sincronizar este cliente no IDface"
                        aria-label="Sincronizar cliente"
                      >
                        <RefreshCw size={13} className={isBusySync ? 'animate-spin' : ''} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal: + Novo link de cadastro */}
      {showNewLinkModal && (
        <div
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowNewLinkModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#121215] border border-white/[0.12] p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <h2 className="text-base font-bold text-white">Novo link de cadastro</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Exige comprovante de endereço e renda automaticamente no IDface.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewLinkModal(false)}
                className="w-9 h-9 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-zinc-300 flex items-center justify-center cursor-pointer"
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#09090B] rounded-xl border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMode('existing')}
                className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'existing' ? 'bg-white text-[#09090B]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Cliente Cadastrado
              </button>
              <button
                type="button"
                onClick={() => setMode('new')}
                className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'new' ? 'bg-white text-[#09090B]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Novo Cliente
              </button>
            </div>

            {mode === 'existing' ? (
              <div className="space-y-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">Selecionar Cliente</label>
                  <select
                    value={selectedClientId}
                    onChange={(e) => setSelectedClientId(e.target.value)}
                    className="fintech-input bg-[#09090B]"
                  >
                    <option value="">Escolha um cliente da carteira...</option>
                    {realClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.cpf ? `(${c.cpf})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={isGenerating || !selectedClientId}
                  onClick={() => {
                    const target = realClients.find((c) => c.id === selectedClientId);
                    if (target) void handleGenerateExisting(target);
                  }}
                  className="w-full h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Link2 size={14} />
                  <span>{isGenerating ? 'Gerando Link...' : 'Gerar e Copiar Link IDface'}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleGenerateNew} className="space-y-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">Nome Completo *</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex: João da Silva"
                    className="fintech-input"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">CPF</label>
                    <input
                      type="text"
                      value={newCpf}
                      onChange={(e) => setNewCpf(e.target.value)}
                      placeholder="000.000.000-00"
                      className="fintech-input"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">WhatsApp</label>
                    <input
                      type="text"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="(00) 00000-0000"
                      className="fintech-input"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">E-mail</label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="cliente@email.com"
                    className="fintech-input"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isGenerating}
                  className="w-full h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus size={14} />
                  <span>
                    {isGenerating ? 'Salvando e Gerando...' : 'Cadastrar e Copiar Link IDface'}
                  </span>
                </button>
              </form>
            )}

            {latestGenerated && latestGenerated.link && (
              <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white truncate">
                    {latestGenerated.client.name}
                  </span>
                  <span className="text-emerald-400 font-medium shrink-0">Link pronto</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={latestGenerated.link}
                    className="w-full h-10 bg-[#09090B] border border-white/[0.10] rounded-lg px-3 font-mono text-[11px] text-zinc-200 outline-none select-all"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await copyTextToClipboard(latestGenerated.link);
                      setCopiedId('latest');
                      onShowToast('Link IDface copiado!');
                      setTimeout(() => setCopiedId(null), 2000);
                    }}
                    className="h-10 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedId === 'latest' ? (
                      <Check size={13} className="text-emerald-400" />
                    ) : (
                      <Copy size={13} />
                    )}
                    <span>Copiar</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={buildWhatsAppDirectUrl(
                      latestGenerated.client.phone,
                      `Olá ${latestGenerated.client.name}! Para concluir seu pré-cadastro com segurança, acesse o link abaixo:\n\n${latestGenerated.link}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MessageCircle size={14} />
                    <span>WhatsApp</span>
                  </a>
                  <a
                    href={latestGenerated.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ExternalLink size={13} />
                    <span>Abrir Link</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Link fixo da loja */}
      {showStoreLinkModal && (
        <div
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowStoreLinkModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#121215] border border-white/[0.12] p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <h2 className="text-base font-bold text-white">Link fixo da loja</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Compartilhe na bio ou WhatsApp para clientes enviarem seus documentos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStoreLinkModal(false)}
                className="w-9 h-9 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-zinc-300 flex items-center justify-center cursor-pointer"
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-300">URL do Link Fixo IDface</label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={storeLinkInput}
                  onChange={(e) => setStoreLinkInput(e.target.value)}
                  placeholder="https://app.useidface.com/..."
                  className="fintech-input flex-1 text-xs"
                />
                {storeLinkInput.trim() && (
                  <button
                    type="button"
                    onClick={async () => {
                      await copyTextToClipboard(storeLinkInput.trim());
                      onShowToast('Link fixo da loja copiado!');
                    }}
                    className="h-10 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Copy size={13} />
                    <span>Copiar</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isSavingStoreLink}
                onClick={() => void handleSaveStoreLink(storeLinkInput)}
                className="h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 size={14} />
                <span>{isSavingStoreLink ? 'Salvando...' : 'Salvar Link'}</span>
              </button>

              <button
                type="button"
                disabled={isGeneratingStoreLink}
                onClick={() => void handleGenerateStoreFixedLink()}
                className="h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Link2 size={14} />
                <span>{isGeneratingStoreLink ? 'Gerando...' : 'Gerar via IDface'}</span>
              </button>
            </div>

            {storeLinkInput.trim() && (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.08]">
                <a
                  href={buildWhatsAppDirectUrl(
                    undefined,
                    `Olá! Faça seu pré-cadastro com segurança na ${settings.companyName || 'Nexus Commerce'} pelo link:\n\n${storeLinkInput.trim()}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <MessageCircle size={14} />
                  <span>Enviar WhatsApp</span>
                </a>
                <a
                  href={storeLinkInput.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ExternalLink size={13} />
                  <span>Abrir Link</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Configurar IDface */}
      {showConfigModal && (
        <div
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowConfigModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#121215] border border-white/[0.12] p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <h2 className="text-base font-bold text-white">Configurar IDface</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Status das variáveis do servidor, Webhook automático e exigências do pré-cadastro.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="w-9 h-9 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] text-zinc-300 flex items-center justify-center cursor-pointer"
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="rounded-xl bg-[#09090B] border border-white/[0.08] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Chave API (IDFACE_API_KEY)</span>
                <span
                  className={
                    isCheckingConfig
                      ? 'text-zinc-400'
                      : configStatus?.hasApiKey
                        ? 'text-emerald-400 font-semibold'
                        : 'text-amber-300 font-semibold'
                  }
                >
                  {isCheckingConfig
                    ? 'Verificando...'
                    : configStatus?.hasApiKey
                      ? 'Configurada'
                      : 'Pendente na Vercel'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-300">Segredo Webhook (IDFACE_WEBHOOK_SECRET)</span>
                <span
                  className={
                    isCheckingConfig
                      ? 'text-zinc-400'
                      : configStatus?.hasWebhookSecret
                        ? 'text-emerald-400 font-semibold'
                        : 'text-amber-300 font-semibold'
                  }
                >
                  {isCheckingConfig
                    ? 'Verificando...'
                    : configStatus?.hasWebhookSecret
                      ? 'Configurado'
                      : 'Pendente na Vercel'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                <span className="text-zinc-400">Exigências automáticas</span>
                <span className="text-zinc-200 font-medium">Endereço + Renda</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                URL do Webhook para cadastrar no painel IDface
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={webhookUrl}
                  className="w-full h-10 bg-[#09090B] border border-white/[0.10] rounded-lg px-3 font-mono text-[11px] text-zinc-200 outline-none select-all"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await copyTextToClipboard(webhookUrl);
                    onShowToast('URL do Webhook copiada!');
                  }}
                  className="h-10 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Copy size={13} />
                  <span>Copiar</span>
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs cursor-pointer"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
