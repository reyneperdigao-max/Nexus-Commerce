import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { Client, IdfaceRegistration, Settings } from '../../types';
import {
  buildWhatsAppDirectUrl,
  copyTextToClipboard,
  getIdfaceStatusMeta,
  IdfaceHttpError,
  isIdfaceCadastroConcluded,
  type IdfaceConfigStatus,
} from '../../lib/idfaceClient';

interface IdfaceCadastroViewProps {
  registrations: IdfaceRegistration[];
  clients: Client[];
  settings: Settings;
  configStatus: IdfaceConfigStatus | null;
  onGenerateNewQueueLink: () => Promise<IdfaceRegistration>;
  onApproveRegistration: (regId: string) => Promise<Client>;
  onRejectRegistration: (regId: string) => Promise<void>;
  onSyncIdface: (
    clientId?: string,
    forceRefresh?: boolean
  ) => Promise<{
    updatedClientsCount: number;
    updatedRegistrationsCount?: number;
    updatedSalesCount: number;
  }>;
  onOpenIdfaceSettings: () => void;
  onOpenClientProfile: (clientName: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

type QueueFilter = 'pendente' | 'aprovado' | 'recusado' | 'all';
type AnalyticsPeriod = 7 | 30 | 90;

function formatExpiresText(iso?: string): string {
  if (!iso) return 'Validade padrão de 72 horas';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Validade padrão de 72 horas';
  return `Válido até ${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })} (72h)`;
}

function formatDateTimeBR(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function IdfaceCadastroView({
  registrations,
  clients,
  settings,
  configStatus,
  onGenerateNewQueueLink,
  onApproveRegistration,
  onRejectRegistration,
  onSyncIdface,
  onOpenIdfaceSettings,
  onOpenClientProfile,
  onShowToast,
}: IdfaceCadastroViewProps) {
  const queueSectionRef = useRef<HTMLElement | null>(null);

  const [periodDays, setPeriodDays] = useState<AnalyticsPeriod>(30);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('pendente');
  const [searchTerm, setSearchTerm] = useState('');

  const [showLinkModal, setShowLinkModal] = useState(false);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [generatedReg, setGeneratedReg] = useState<IdfaceRegistration | null>(null);
  const [generateError, setGenerateError] = useState<{
    statusCode?: number;
    message: string;
    details?: string;
  } | null>(null);

  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [syncError, setSyncError] = useState<{ statusCode?: number; message: string } | null>(null);
  const [busyApproveId, setBusyApproveId] = useState<string | null>(null);
  const [busyRejectId, setBusyRejectId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const apiKeyMissing = configStatus !== null && !configStatus.hasApiKey;

  const analytics = useMemo(() => {
    const cutoffMs = Date.now() - periodDays * 24 * 60 * 60 * 1000;
    const inPeriod = registrations.filter((r) => {
      const ts = Date.parse(r.updatedAt || r.createdAt);
      return !Number.isFinite(ts) || ts >= cutoffMs;
    });

    const linksCreated = inPeriod.length;
    const concludedList = inPeriod.filter((r) => isIdfaceCadastroConcluded(r.verificationStatus));
    const concludedCount = concludedList.length;
    const completionPct = linksCreated > 0 ? Math.round((concludedCount / linksCreated) * 100) : 0;

    const inProgressCount = inPeriod.filter((r) => {
      if (isIdfaceCadastroConcluded(r.verificationStatus)) return false;
      const s = String(r.verificationStatus || '').toLowerCase();
      return s !== 'recusado' && s !== 'rejeitado' && s !== 'cancelado' && r.approvalStatus !== 'recusado';
    }).length;

    const scores = concludedList
      .map((r) => r.faceScore)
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
  }, [registrations, periodDays]);

  const queueCounts = useMemo(() => {
    let pendente = 0;
    let aprovado = 0;
    let recusado = 0;
    for (const r of registrations) {
      if (r.approvalStatus === 'aprovado') aprovado += 1;
      else if (r.approvalStatus === 'recusado') recusado += 1;
      else pendente += 1;
    }
    return {
      pendente,
      aprovado,
      recusado,
      all: registrations.length,
    };
  }, [registrations]);

  const filteredRegistrations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registrations.filter((reg) => {
      if (queueFilter !== 'all' && reg.approvalStatus !== queueFilter) {
        return false;
      }
      if (!q) return true;
      return (
        Boolean(reg.name && reg.name.toLowerCase().includes(q)) ||
        Boolean(reg.cpf && reg.cpf.toLowerCase().includes(q)) ||
        Boolean(reg.phone && reg.phone.toLowerCase().includes(q)) ||
        Boolean(reg.email && reg.email.toLowerCase().includes(q)) ||
        reg.cadastroId.toLowerCase().includes(q) ||
        Boolean(reg.referencia && reg.referencia.toLowerCase().includes(q))
      );
    });
  }, [registrations, queueFilter, searchTerm]);

  const triggerGenerateLink = async () => {
    setShowLinkModal(true);
    setIsGeneratingLink(true);
    setGenerateError(null);
    setGeneratedReg(null);

    try {
      const created = await onGenerateNewQueueLink();
      setGeneratedReg(created);
      onShowToast('Link real de cadastro IDface gerado!');
    } catch (err: any) {
      const statusCode = err instanceof IdfaceHttpError ? err.statusCode : undefined;
      const details = err instanceof IdfaceHttpError ? err.details : undefined;
      const message = err?.message || 'Erro ao gerar link na API do IDface.';
      setGenerateError({ statusCode, message, details });
      onShowToast(statusCode ? `Erro HTTP ${statusCode}: ${message}` : message, 'error');
    } finally {
      setIsGeneratingLink(false);
    }
  };

  const handleSyncAll = async () => {
    setIsSyncingAll(true);
    setSyncError(null);
    try {
      const res = await onSyncIdface(undefined, true);
      const totalUpdated = (res.updatedRegistrationsCount || 0) + (res.updatedClientsCount || 0);
      onShowToast(
        totalUpdated > 0
          ? `${totalUpdated} registro(s) atualizado(s) com a API do IDface!`
          : 'Fila sincronizada com o IDface.'
      );
    } catch (err: any) {
      const statusCode = err instanceof IdfaceHttpError ? err.statusCode : undefined;
      const message = err?.message || 'Erro ao sincronizar cadastros no IDface.';
      setSyncError({ statusCode, message });
      onShowToast(message, 'error');
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleApprove = async (reg: IdfaceRegistration) => {
    setBusyApproveId(reg.id);
    try {
      const savedClient = await onApproveRegistration(reg.id);
      onShowToast(`Cliente "${savedClient.name}" aprovado e adicionado à aba Clientes!`);
    } catch (err: any) {
      onShowToast(err?.message || 'Não foi possível aprovar este cadastro.', 'error');
    } finally {
      setBusyApproveId(null);
    }
  };

  const handleReject = async (reg: IdfaceRegistration) => {
    setBusyRejectId(reg.id);
    try {
      await onRejectRegistration(reg.id);
      onShowToast('Cadastro marcado como recusado e mantido fora da aba Clientes.');
    } catch (err: any) {
      onShowToast(err?.message || 'Não foi possível recusar este cadastro.', 'error');
    } finally {
      setBusyRejectId(null);
    }
  };

  const handleCopyLink = async (link: string, key: string) => {
    await copyTextToClipboard(link);
    setCopiedKey(key);
    onShowToast('Link copiado para a área de transferência!');
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const storeDisplayName = (settings.companyName || 'Nexus Commerce').trim();

  const buildShareMessage = (link: string, name?: string) =>
    `Olá${name ? ` ${name}` : ''}! Para concluirmos seu cadastro na ${storeDisplayName} com verificação facial e envio de documentos, acesse o link abaixo (válido por 72 horas):\n\n${link}`;

  return (
    <div className="flex flex-col gap-5 animate-view-enter">
      {/* Aviso claro quando IDFACE_API_KEY não está configurada */}
      {apiKeyMissing && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-100">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-200">
                Chave da API IDface (IDFACE_API_KEY) ainda não configurada no servidor
              </p>
              <p className="text-amber-200/80 leading-relaxed">
                Configure sua chave <span className="font-mono">mva_...</span> em Configurações &gt; IDface e confirme a ativação da loja no painel IDface antes de gerar links reais.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenIdfaceSettings}
            className="h-9 px-4 rounded-xl bg-amber-400 text-black font-bold text-xs hover:brightness-95 transition-all shrink-0 cursor-pointer"
          >
            Configurar em Ajustes
          </button>
        </div>
      )}

      {/* Barra Superior de Ações (estilo MVloc) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => queueSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="h-10 px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-xs sm:text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Users size={15} className="text-zinc-400 shrink-0" />
            <span>Fila de aprovação ({queueCounts.pendente})</span>
          </button>

          <button
            type="button"
            onClick={onOpenIdfaceSettings}
            className="h-10 px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-xs sm:text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
          >
            <SettingsIcon size={15} className="text-zinc-400 shrink-0" />
            <span>Configurar API & Webhook</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 ml-auto">
          <button
            type="button"
            disabled={isSyncingAll}
            onClick={handleSyncAll}
            className="h-11 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.12] text-zinc-100 text-xs sm:text-[13px] font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={isSyncingAll ? 'animate-spin' : ''} />
            <span>{isSyncingAll ? 'Sincronizando...' : 'Sincronizar / Atualizar'}</span>
          </button>

          <button
            type="button"
            disabled={isGeneratingLink}
            onClick={() => void triggerGenerateLink()}
            className="h-11 px-4 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] text-xs sm:text-[13px] font-bold flex items-center gap-2 hover:brightness-95 transition-all cursor-pointer shadow-sm disabled:opacity-60"
          >
            <Plus size={16} className="shrink-0" />
            <span>Novo link de cadastro</span>
          </button>
        </div>
      </div>

      {/* Cartão Principal Branco IDface | Analytics */}
      <section className="rounded-3xl bg-white text-zinc-950 border border-zinc-200/90 shadow-2xl overflow-hidden">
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

        <div className="p-5 sm:p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Visão geral</h1>
            <p className="text-[13px] sm:text-sm text-zinc-500 mt-1.5 leading-relaxed max-w-2xl">
              Gere links individuais com coleta obrigatória de endereço e renda, acompanhe alertas de verificação e aprove manualmente quem entra na aba Clientes.
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl border border-zinc-200 bg-white shadow-xs">
            {([7, 30, 90] as const).map((days) => {
              const active = periodDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setPeriodDays(days)}
                  className={`h-9 px-3.5 rounded-lg text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
                    active ? 'bg-[#2563EB] text-white shadow-xs' : 'text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  {days} dias
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between min-h-[126px]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                LINKS GERADOS
              </span>
              <div>
                <div className="text-3xl font-bold tracking-tight text-zinc-950">{analytics.linksCreated}</div>
                <p className="text-xs text-zinc-500 mt-1">
                  {analytics.linksCreated > 0
                    ? `nos últimos ${periodDays} dias`
                    : 'Nenhum link gerado neste período'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between min-h-[126px]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                CONCLUÍDOS NO IDFACE
              </span>
              <div>
                <div className="text-3xl font-bold tracking-tight text-zinc-950">{analytics.concludedCount}</div>
                <p className="text-xs text-zinc-500 mt-1">
                  {analytics.linksCreated > 0 ? `${analytics.completionPct}% de conclusão` : '—'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between min-h-[126px]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                AGUARDANDO APROVAÇÃO
              </span>
              <div>
                <div className="text-3xl font-bold tracking-tight text-zinc-950">{queueCounts.pendente}</div>
                <p className="text-xs text-zinc-500 mt-1">
                  {analytics.inProgressCount > 0
                    ? `${analytics.inProgressCount} em preenchimento`
                    : 'Fila pronta para revisão'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between min-h-[126px]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                NOTA DO ROSTO
              </span>
              <div>
                <div className="text-3xl font-bold tracking-tight text-zinc-950">{analytics.avgFaceScore}</div>
                <p className="text-xs text-zinc-500 mt-1">
                  {analytics.hasScores ? 'Média de similaridade facial' : 'Sem dados suficientes'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Fila de Cadastros Recebidos / Pendentes de Aprovação */}
      <section ref={queueSectionRef} className="glass-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <UserCheck size={18} className="text-zinc-300" />
              Cadastros Recebidos / Pendentes de Aprovação
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Um cliente só é gravado na aba Clientes quando você clicar em <strong>Aprovar</strong>. Cadastros recusados nunca vão para Clientes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'pendente', label: `Pendentes (${queueCounts.pendente})` },
                { id: 'aprovado', label: `Aprovados (${queueCounts.aprovado})` },
                { id: 'recusado', label: `Recusados (${queueCounts.recusado})` },
                { id: 'all', label: `Todos (${queueCounts.all})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueFilter(tab.id)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  queueFilter === tab.id
                    ? 'bg-white text-black border-white'
                    : 'bg-white/[0.04] text-zinc-300 border-[#23272F] hover:bg-white/[0.08]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {syncError && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-200">
            <span>
              {syncError.statusCode ? <strong>HTTP {syncError.statusCode} — </strong> : null}
              {syncError.message}
            </span>
            {(syncError.statusCode === 503 || syncError.statusCode === 401) && (
              <button
                type="button"
                onClick={onOpenIdfaceSettings}
                className="h-7 px-3 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-white font-semibold shrink-0 cursor-pointer"
              >
                Ajustar Chave API
              </button>
            )}
          </div>
        )}

        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome, CPF, telefone, referência ou ID do cadastro..."
            className="fintech-input pl-10"
          />
        </div>

        {filteredRegistrations.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#000000]/50 border border-[#23272F] text-center space-y-2.5">
            <p className="text-sm font-semibold text-zinc-200">
              {registrations.length === 0
                ? 'Nenhum link de cadastro IDface gerado ainda.'
                : 'Nenhum registro nesta categoria ou filtro.'}
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Clique em <strong>+ Novo link de cadastro</strong> acima para gerar um link real na API do IDface e acompanhar aqui quando o cliente concluir o envio.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredRegistrations.map((reg) => {
              const verMeta = getIdfaceStatusMeta(reg.verificationStatus, 'cadastro');
              const verBadgeClass =
                verMeta.tone === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : verMeta.tone === 'warning'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                    : verMeta.tone === 'danger'
                      ? 'bg-red-500/10 border-red-500/30 text-red-300'
                      : 'bg-white/[0.04] border-white/[0.12] text-zinc-300';

              const approvalBadgeClass =
                reg.approvalStatus === 'aprovado'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : reg.approvalStatus === 'recusado'
                    ? 'bg-red-500/15 border-red-500/35 text-red-300'
                    : 'bg-blue-500/15 border-blue-500/35 text-blue-300';

              const approvalLabel =
                reg.approvalStatus === 'aprovado'
                  ? 'Aprovado em Clientes'
                  : reg.approvalStatus === 'recusado'
                    ? 'Recusado'
                    : 'Pendente de Aprovação';

              const approvedClient = reg.approvedClientId
                ? clients.find((c) => c.id === reg.approvedClientId)
                : undefined;

              return (
                <div
                  key={reg.id}
                  className="p-4 sm:p-5 rounded-2xl bg-[#000000]/75 border border-[#23272F] flex flex-col gap-4"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-white truncate">
                          {reg.name || 'Aguardando preenchimento pelo cliente'}
                        </h3>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${verBadgeClass}`}>
                          IDface: {verMeta.label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${approvalBadgeClass}`}>
                          {approvalLabel}
                        </span>
                        {reg.faceScore !== undefined && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white/[0.06] border border-white/[0.12] text-zinc-200">
                            Rosto: {reg.faceScore}%
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-zinc-500 font-mono break-all">
                        cadastro_id: {reg.cadastroId}
                        {reg.referencia ? ` · ref: ${reg.referencia}` : ''}
                        {` · criado em ${formatDateTimeBR(reg.createdAt)}`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(reg.link, `row_${reg.id}`)}
                        className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedKey === `row_${reg.id}` ? (
                          <Check size={13} className="text-emerald-400" />
                        ) : (
                          <Copy size={13} />
                        )}
                        <span>{copiedKey === `row_${reg.id}` ? 'Copiado' : 'Copiar link'}</span>
                      </button>

                      <a
                        href={buildWhatsAppDirectUrl(reg.phone, buildShareMessage(reg.link, reg.name))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3 rounded-xl bg-[#005c4b]/70 hover:bg-[#005c4b] border border-emerald-500/30 text-xs font-semibold text-emerald-100 flex items-center gap-1.5"
                      >
                        <MessageCircle size={13} />
                        <span>WhatsApp</span>
                      </a>

                      <a
                        href={reg.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-zinc-300 flex items-center justify-center"
                        title="Abrir link IDface"
                      >
                        <ExternalLink size={13} />
                      </a>
                    </div>
                  </div>

                  {/* Dados Recebidos */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">CPF / RG</span>
                      <span className="text-zinc-200 font-medium mt-0.5 block">
                        {reg.cpf || '—'}
                        {reg.rg ? ` · RG ${reg.rg}` : ''}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Telefone / E-mail</span>
                      <span className="text-zinc-200 font-medium mt-0.5 block truncate">
                        {reg.phone || '—'}
                        {reg.email ? ` · ${reg.email}` : ''}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Endereço</span>
                      <span className="text-zinc-200 font-medium mt-0.5 block truncate" title={reg.address || ''}>
                        {reg.address || '—'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Renda Declarada</span>
                      <span className="text-zinc-200 font-medium mt-0.5 block">{reg.income || '—'}</span>
                    </div>
                  </div>

                  {/* Alertas do IDface */}
                  {reg.alerts && reg.alerts.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1 mr-1">
                        <ShieldAlert size={13} />
                        Alertas IDface:
                      </span>
                      {reg.alerts.map((alertText, idx) => (
                        <span
                          key={`${reg.id}_alert_${idx}`}
                          className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-100"
                        >
                          {alertText}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Barra de Ação: Aprovar / Recusar / Ver em Clientes */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                    <span className="text-[11px] text-zinc-500 flex items-center gap-1.5">
                      <Clock size={12} />
                      {formatExpiresText(reg.expiresAt)}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {reg.approvalStatus === 'pendente' && (
                        <>
                          <button
                            type="button"
                            disabled={busyApproveId === reg.id || busyRejectId === reg.id}
                            onClick={() => void handleReject(reg)}
                            className="h-9 px-3.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle size={14} />
                            <span>{busyRejectId === reg.id ? 'Recusando...' : 'Recusar'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyApproveId === reg.id || busyRejectId === reg.id}
                            onClick={() => void handleApprove(reg)}
                            className="h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
                          >
                            <CheckCircle2 size={14} />
                            <span>{busyApproveId === reg.id ? 'Aprovando...' : 'Aprovar e Salvar em Clientes'}</span>
                          </button>
                        </>
                      )}

                      {reg.approvalStatus === 'aprovado' && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenClientProfile(approvedClient?.name || reg.name || '')
                          }
                          className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>Abrir ficha em Clientes</span>
                          <ArrowUpRight size={13} />
                        </button>
                      )}

                      {reg.approvalStatus === 'recusado' && (
                        <span className="text-[11px] text-red-400/90 font-medium">
                          Recusado — não adicionado à aba Clientes
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal MVloc — Link Real Gerado via POST /api/idface/criar-cadastro */}
      {showLinkModal && (
        <div
          className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !isGeneratingLink && setShowLinkModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-[#0E1014] border border-[#23272F] shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-white/[0.08] border border-white/[0.14] flex items-center justify-center text-white shrink-0">
                  <Link2 size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Novo link de cadastro IDface</h3>
                  <p className="text-xs text-zinc-400">
                    Coleta automática com exigência de endereço e renda (validade 72h).
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isGeneratingLink}
                onClick={() => setShowLinkModal(false)}
                className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Fechar modal"
              >
                <X size={16} />
              </button>
            </div>

            {isGeneratingLink ? (
              <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                <Loader2 size={28} className="text-white animate-spin" />
                <p className="text-sm font-semibold text-zinc-200">
                  Gerando link real na API do IDface...
                </p>
                <p className="text-xs text-zinc-500">
                  Enviando POST /v1/cadastros com validade de 72 horas.
                </p>
              </div>
            ) : generateError ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/35 space-y-2">
                  <div className="flex items-center gap-2 text-red-300 font-bold text-xs uppercase tracking-wider">
                    <AlertTriangle size={15} />
                    <span>
                      Falha na API do IDface
                      {generateError.statusCode ? ` (HTTP ${generateError.statusCode})` : ''}
                    </span>
                  </div>
                  <p className="text-xs text-red-100 leading-relaxed">{generateError.message}</p>
                  {generateError.details && (
                    <pre className="p-2.5 rounded-lg bg-black/50 border border-red-500/20 text-[11px] text-red-200/90 font-mono whitespace-pre-wrap break-all max-h-32 overflow-y-auto">
                      {generateError.details}
                    </pre>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLinkModal(false);
                      onOpenIdfaceSettings();
                    }}
                    className="h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.12] text-xs font-semibold text-zinc-200 cursor-pointer"
                  >
                    Configurações IDface
                  </button>
                  <button
                    type="button"
                    onClick={() => void triggerGenerateLink()}
                    className="h-10 px-4 rounded-xl bg-white text-black text-xs font-bold hover:brightness-95 cursor-pointer"
                  >
                    Tentar novamente
                  </button>
                </div>
              </div>
            ) : generatedReg ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-xs">
                  <span className="text-emerald-200 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 size={15} className="text-emerald-400" />
                    Link gerado com sucesso
                  </span>
                  <span className="text-emerald-300/80 font-mono text-[11px]">
                    ID: {generatedReg.cadastroId}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300 block">
                    Link real retornado pelo IDface
                  </label>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={generatedReg.link}
                      onClick={(e) => (e.target as HTMLInputElement).select()}
                      className="fintech-input flex-1 font-mono text-xs text-white"
                    />
                    <a
                      href={generatedReg.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-11 w-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] flex items-center justify-center text-zinc-200 shrink-0"
                      title="Abrir link"
                    >
                      <ExternalLink size={15} />
                    </a>
                  </div>
                  <p className="text-[11px] text-zinc-400 flex items-center gap-1.5 pt-0.5">
                    <Clock size={12} />
                    {formatExpiresText(generatedReg.expiresAt)}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink(generatedReg.link, 'modal_copy')}
                    className="h-11 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'modal_copy' ? (
                      <Check size={14} className="text-emerald-400" />
                    ) : (
                      <Copy size={14} />
                    )}
                    <span>{copiedKey === 'modal_copy' ? 'Copiado!' : 'Copiar link'}</span>
                  </button>

                  <a
                    href={buildWhatsAppDirectUrl(undefined, buildShareMessage(generatedReg.link))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-11 px-3 rounded-xl bg-[#005c4b] hover:bg-[#006d59] border border-emerald-400/30 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle size={14} />
                    <span>Enviar pelo WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => void triggerGenerateLink()}
                    className="h-11 px-3 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] text-xs font-bold flex items-center justify-center gap-1.5 hover:brightness-95 cursor-pointer"
                  >
                    <RefreshCw size={14} />
                    <span>Gerar outro</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
