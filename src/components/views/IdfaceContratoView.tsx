import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileSignature,
  FileText,
  MessageCircle,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Client, Sale } from '../../types';
import { findClientForSale } from '../../lib/attachmentUtils';
import {
  buildWhatsAppDirectUrl,
  copyTextToClipboard,
  getIdfaceStatusMeta,
  isIdfaceCadastroConcluded,
} from '../../lib/idfaceClient';

interface IdfaceContratoViewProps {
  sales: Sale[];
  clients: Client[];
  money: (val: number) => string;
  onGenerateIdfaceContract: (
    sale: Sale,
    clientRecord?: Client | null
  ) => Promise<{
    sale: Sale;
    contratoId: string;
    link: string;
    status: string;
  }>;
  onSyncIdface: (
    saleId?: string,
    forceRefresh?: boolean
  ) => Promise<{ updatedClientsCount: number; updatedSalesCount: number }>;
  onViewContract: (sale: Sale) => void;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

type ContratoFilter = 'all' | 'signed' | 'pending' | 'unsent';

export function IdfaceContratoView({
  sales,
  clients,
  money,
  onGenerateIdfaceContract,
  onSyncIdface,
  onViewContract,
  onShowToast,
}: IdfaceContratoViewProps) {
  const [selectedSaleId, setSelectedSaleId] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingSaleId, setGeneratingSaleId] = useState<string | null>(null);
  const [syncingSaleId, setSyncingSaleId] = useState<string | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<ContratoFilter>('all');

  const crediarioSales = useMemo(
    () =>
      sales
        .filter((s) => !s.saleType || s.saleType === 'crediario')
        .sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '')),
    [sales]
  );

  const stats = useMemo(() => {
    let signed = 0;
    let pending = 0;
    let unsent = 0;
    crediarioSales.forEach((s) => {
      const st = String(s.idfaceStatus || '').toLowerCase();
      if (st === 'assinado' || st === 'signed') signed += 1;
      else if (s.idfaceContratoId || s.idfaceContratoLink) pending += 1;
      else unsent += 1;
    });
    return { total: crediarioSales.length, signed, pending, unsent };
  }, [crediarioSales]);

  const filteredSales = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return crediarioSales.filter((s) => {
      const st = String(s.idfaceStatus || '').toLowerCase();
      const isSigned = st === 'assinado' || st === 'signed';
      const hasContract = Boolean(s.idfaceContratoId || s.idfaceContratoLink);
      if (statusFilter === 'signed' && !isSigned) return false;
      if (statusFilter === 'pending' && (isSigned || !hasContract)) return false;
      if (statusFilter === 'unsent' && hasContract) return false;

      if (!q) return true;
      return (
        s.client.toLowerCase().includes(q) ||
        (s.productName || '').toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
      );
    });
  }, [crediarioSales, searchTerm, statusFilter]);

  const selectedSale = useMemo(
    () => crediarioSales.find((s) => s.id === selectedSaleId) || null,
    [crediarioSales, selectedSaleId]
  );
  const selectedSaleClient = selectedSale ? findClientForSale(selectedSale, clients) : null;
  const selectedHasVerifiedCadastro = Boolean(
    selectedSaleClient?.idfaceCadastroId && isIdfaceCadastroConcluded(selectedSaleClient?.idfaceStatus)
  );

  const handleSyncAll = async () => {
    setIsSyncingAll(true);
    try {
      const res = await onSyncIdface(undefined, true);
      onShowToast(
        res.updatedSalesCount > 0
          ? `${res.updatedSalesCount} contrato(s) atualizado(s) com o IDface!`
          : 'Contratos sincronizados com o IDface.'
      );
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao sincronizar contratos no IDface.', 'error');
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleGenerateContract = async (sale: Sale) => {
    const clientRec = findClientForSale(sale, clients);
    setGeneratingSaleId(sale.id);
    setIsGenerating(true);
    try {
      const res = await onGenerateIdfaceContract(sale, clientRec);
      if (res.link) {
        await copyTextToClipboard(res.link);
        setCopiedId(sale.id);
        setTimeout(() => setCopiedId(null), 2500);
      }
      onShowToast('Contrato IDface gerado e link copiado!');
    } catch (err: any) {
      onShowToast(err?.message || 'Não foi possível gerar o contrato no IDface.', 'error');
    } finally {
      setGeneratingSaleId(null);
      setIsGenerating(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 animate-view-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Contrato · IDface
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-400 mt-0.5">
            Gere contratos digitais limpos no IDface (envio manual via link/WhatsApp) e acompanhe assinaturas.
          </p>
        </div>

        <button
          type="button"
          disabled={isSyncingAll}
          onClick={handleSyncAll}
          className="h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
        >
          <RefreshCw size={14} className={isSyncingAll ? 'animate-spin' : ''} />
          <span>{isSyncingAll ? 'Sincronizando...' : 'Sincronizar Contratos'}</span>
        </button>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4">
          <span className="text-xs text-zinc-400 block">Vendas em Crediário</span>
          <strong className="text-2xl font-semibold text-white tabular-nums mt-1 block">
            {stats.total}
          </strong>
        </div>
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4">
          <span className="text-xs text-zinc-400 block">Assinados IDface</span>
          <strong className="text-2xl font-semibold text-emerald-400 tabular-nums mt-1 block">
            {stats.signed}
          </strong>
        </div>
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4">
          <span className="text-xs text-zinc-400 block">Aguardando / Análise</span>
          <strong className="text-2xl font-semibold text-amber-300 tabular-nums mt-1 block">
            {stats.pending}
          </strong>
        </div>
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4">
          <span className="text-xs text-zinc-400 block">Ainda Não Gerados</span>
          <strong className="text-2xl font-semibold text-zinc-300 tabular-nums mt-1 block">
            {stats.unsent}
          </strong>
        </div>
      </div>

      {/* Gerador Rápido por Venda */}
      <section className="bg-[#121215] border border-white/[0.08] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Gerar Contrato Eletrônico IDface</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {selectedSale
                ? selectedHasVerifiedCadastro
                  ? `Pré-cadastro IDface verificado de ${selectedSale.client} será vinculado automaticamente.`
                  : `Será enviado com os dados do signatário (${selectedSale.client}) e canal manual ('nenhum').`
                : 'Selecione uma venda de crediário para gerar e copiar o link do contrato.'}
            </p>
          </div>
          <FileSignature size={17} className="text-blue-400 shrink-0 hidden sm:block" />
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <select
            value={selectedSaleId}
            onChange={(e) => setSelectedSaleId(e.target.value)}
            className="fintech-input bg-[#09090B] flex-1"
          >
            <option value="">Selecione um contrato / venda de crediário...</option>
            {crediarioSales.map((s) => (
              <option key={s.id} value={s.id}>
                CT-{s.id.substring(0, 8).toUpperCase()} · {s.client} · {s.productName} ({money(s.total)})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={isGenerating || !selectedSale}
            onClick={() => {
              if (selectedSale) void handleGenerateContract(selectedSale);
            }}
            className="h-11 px-5 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
          >
            <FileSignature size={14} />
            <span>{isGenerating ? 'Gerando Contrato...' : 'Gerar e Copiar Contrato'}</span>
          </button>
        </div>
      </section>

      {/* Lista de Contratos */}
      <section className="bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
        <div className="p-4 sm:p-5 border-b border-white/[0.08] flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">Contratos de Crediário</h2>
            <div className="flex items-center gap-1 p-1 bg-[#09090B] rounded-xl border border-white/[0.08] overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'signed', label: 'Assinados' },
                  { id: 'pending', label: 'Pendentes' },
                  { id: 'unsent', label: 'Não Gerados' },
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
              placeholder="Buscar contrato por cliente, aparelho ou código..."
              className="h-10 w-full bg-[#09090B] border border-white/[0.08] focus:border-white/25 rounded-xl pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none"
            />
          </div>
        </div>

        {filteredSales.length === 0 ? (
          <div className="p-10 text-center flex flex-col items-center gap-2">
            <FileSignature size={28} className="text-zinc-500" />
            <p className="text-sm font-medium text-zinc-200">Nenhum contrato localizado</p>
            <p className="text-xs text-zinc-500">
              Ajuste os filtros ou registre uma venda no crediário.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filteredSales.map((sale) => {
              const clientRec = findClientForSale(sale, clients);
              const meta = getIdfaceStatusMeta(sale.idfaceStatus, 'contrato');
              const statusColorClass =
                meta.tone === 'success'
                  ? 'text-emerald-400'
                  : meta.tone === 'warning'
                    ? 'text-amber-300'
                    : meta.tone === 'danger'
                      ? 'text-red-400'
                      : 'text-zinc-400';
              const isBusyGen = generatingSaleId === sale.id;
              const isBusySync = syncingSaleId === sale.id;
              const contractLink = sale.idfaceContratoLink;
              const whatsappUrl = contractLink
                ? buildWhatsAppDirectUrl(
                    sale.clientPhone || clientRec?.phone,
                    `Olá ${sale.client}! Seu contrato Nº CT-${sale.id.substring(0, 8).toUpperCase()} está disponível para assinatura eletrônica via IDface:\n\n${contractLink}`
                  )
                : '';

              return (
                <div
                  key={sale.id}
                  className="p-4 hover:bg-white/[0.02] transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-sm font-semibold text-white truncate">
                        {sale.client}
                      </strong>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className="text-xs font-mono text-zinc-400">
                        CT-{sale.id.substring(0, 8).toUpperCase()}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className={`text-xs font-medium ${statusColorClass}`}>{meta.label}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-1 tabular-nums">
                      <span>{sale.productName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-200 font-medium">{money(sale.total)}</span>
                      {sale.installmentsCount ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{sale.installmentsCount}x</span>
                        </>
                      ) : null}
                      {clientRec?.idfaceCadastroId &&
                        isIdfaceCadastroConcluded(clientRec.idfaceStatus) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-400/90">Pré-cadastro verificado</span>
                          </>
                        )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusyGen}
                      onClick={() => void handleGenerateContract(sale)}
                      className="h-9 px-3 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <FileSignature size={12} />
                      <span>
                        {isBusyGen ? 'Gerando...' : contractLink ? 'Novo Link' : 'Gerar IDface'}
                      </span>
                    </button>

                    {contractLink && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await copyTextToClipboard(contractLink);
                            setCopiedId(sale.id);
                            onShowToast('Link do contrato copiado!');
                            setTimeout(() => setCopiedId(null), 2000);
                          }}
                          className="h-9 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-100 text-xs font-medium flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === sale.id ? (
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
                        >
                          <MessageCircle size={12} />
                          <span>WhatsApp</span>
                        </a>

                        <a
                          href={contractLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-9 w-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-zinc-200 flex items-center justify-center cursor-pointer"
                          title="Abrir link no IDface"
                          aria-label="Abrir contrato"
                        >
                          <ExternalLink size={12} />
                        </a>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => onViewContract(sale)}
                      className="h-9 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-zinc-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
                      title="Visualizar contrato completo"
                    >
                      <FileText size={12} />
                      <span>Ver PDF</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusySync}
                      onClick={async () => {
                        setSyncingSaleId(sale.id);
                        try {
                          const res = await onSyncIdface(sale.id, true);
                          onShowToast(
                            res.updatedSalesCount > 0
                              ? 'Status do contrato atualizado!'
                              : 'Contrato sincronizado.'
                          );
                        } catch (err: any) {
                          onShowToast(err?.message || 'Erro ao sincronizar contrato.', 'error');
                        } finally {
                          setSyncingSaleId(null);
                        }
                      }}
                      className="h-9 w-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-zinc-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
                      title="Sincronizar status no IDface"
                      aria-label="Sincronizar contrato"
                    >
                      <RefreshCw size={13} className={isBusySync ? 'animate-spin' : ''} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
