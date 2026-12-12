import React, { useEffect, useState } from 'react';
import { Client, Sale, Settings } from '../types';
import {
  X,
  Copy,
  Check,
  MessageCircle,
  PenTool,
  ShieldCheck,
  Link2,
  ExternalLink,
  RotateCcw,
  RefreshCw,
  FileSignature,
} from 'lucide-react';
import {
  getSigningLink,
  getDevPreviewSigningLink,
  isDevPreviewHost,
  buildSigningWhatsAppText,
} from '../lib/signatureService';
import {
  buildWhatsAppDirectUrl,
  copyTextToClipboard,
  getIdfaceStatusMeta,
  isIdfaceCadastroConcluded,
} from '../lib/idfaceClient';

interface ShareSigningLinkModalProps {
  sale: Sale;
  settings: Settings;
  clientRecord?: Client | null;
  onClose: () => void;
  onSignOnDevice: (sale: Sale) => void;
  onViewAudit?: (sale: Sale) => void;
  onResetSignature?: (sale: Sale) => void;
  onGenerateIdfaceContract?: (
    sale: Sale,
    clientRecord?: Client | null
  ) => Promise<{
    sale: Sale;
    contratoId: string;
    link: string;
    status: string;
  }>;
  onSyncIdfaceSale?: (
    saleId: string,
    forceRefresh?: boolean
  ) => Promise<{ updatedClientsCount: number; updatedSalesCount: number }>;
  onShowToast?: (msg: string, type?: 'success' | 'error') => void;
}

export const ShareSigningLinkModal: React.FC<ShareSigningLinkModalProps> = ({
  sale,
  settings,
  clientRecord,
  onClose,
  onSignOnDevice,
  onViewAudit,
  onResetSignature,
  onGenerateIdfaceContract,
  onSyncIdfaceSale,
  onShowToast,
}) => {
  const [copied, setCopied] = useState(false);
  const [copiedIdface, setCopiedIdface] = useState(false);
  const [isGeneratingIdface, setIsGeneratingIdface] = useState(false);
  const [isSyncingIdface, setIsSyncingIdface] = useState(false);
  const [idfaceOverride, setIdfaceOverride] = useState<{
    saleId: string;
    idfaceContratoId?: string;
    idfaceContratoLink?: string;
    idfaceStatus?: string;
    idfaceUpdatedAt?: string;
  } | null>(null);

  const inDevPreview = isDevPreviewHost();
  const [linkMode, setLinkMode] = useState<'public' | 'preview'>('public');

  useEffect(() => {
    setIdfaceOverride(null);
  }, [sale.id]);

  const activeSale: Sale =
    idfaceOverride && idfaceOverride.saleId === sale.id
      ? {
          ...sale,
          idfaceContratoId: idfaceOverride.idfaceContratoId ?? sale.idfaceContratoId,
          idfaceContratoLink: idfaceOverride.idfaceContratoLink ?? sale.idfaceContratoLink,
          idfaceStatus: idfaceOverride.idfaceStatus ?? sale.idfaceStatus,
          idfaceUpdatedAt: idfaceOverride.idfaceUpdatedAt ?? sale.idfaceUpdatedAt,
        }
      : sale;

  const publicUrl = getSigningLink(activeSale.id);
  const previewUrl = getDevPreviewSigningLink(activeSale.id);
  const signingUrl = inDevPreview && linkMode === 'preview' ? previewUrl : publicUrl;

  const sigImg = activeSale.signatureImage || activeSale.signature?.signatureImage;
  const isSigned = !!(sigImg || activeSale.isSigned || activeSale.signature?.signed);
  const companyName = settings.companyName || 'NEXUS COMMERCE';

  const money = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

  const rawPhone = (activeSale.clientPhone || clientRecord?.phone || '').replace(/\D/g, '');
  const message = buildSigningWhatsAppText(activeSale.client, companyName, activeSale.id, signingUrl);
  const encoded = encodeURIComponent(message);
  const whatsappUrl = rawPhone
    ? `https://wa.me/55${rawPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;

  const idfaceStatusMeta = getIdfaceStatusMeta(activeSale.idfaceStatus, 'contrato');
  const hasConcludedCadastro = Boolean(
    clientRecord?.idfaceCadastroId && isIdfaceCadastroConcluded(clientRecord?.idfaceStatus)
  );
  const idfaceLink = activeSale.idfaceContratoLink || '';
  const idfaceWhatsappUrl = idfaceLink
    ? buildWhatsAppDirectUrl(
        activeSale.clientPhone || clientRecord?.phone,
        `Olá ${activeSale.client}! Segue o link oficial IDface para assinatura eletrônica do seu contrato (${activeSale.productName}) com a ${companyName}:\n\n${idfaceLink}`
      )
    : '';

  const handleCopyLink = async () => {
    await copyTextToClipboard(signingUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyIdfaceLink = async () => {
    if (!idfaceLink) return;
    await copyTextToClipboard(idfaceLink);
    setCopiedIdface(true);
    setTimeout(() => setCopiedIdface(false), 2000);
    onShowToast?.('Link do contrato IDface copiado!');
  };

  const handleGenerateIdface = async () => {
    if (!onGenerateIdfaceContract) return;
    setIsGeneratingIdface(true);
    try {
      const result = await onGenerateIdfaceContract(activeSale, clientRecord);
      setIdfaceOverride({
        saleId: activeSale.id,
        idfaceContratoId: result.contratoId,
        idfaceContratoLink: result.link,
        idfaceStatus: result.status,
        idfaceUpdatedAt: new Date().toISOString(),
      });
      onShowToast?.('Contrato eletrônico IDface gerado com sucesso!');
    } catch (err: any) {
      onShowToast?.(err?.message || 'Não foi possível gerar o contrato no IDface.', 'error');
    } finally {
      setIsGeneratingIdface(false);
    }
  };

  const handleSyncIdface = async () => {
    if (!onSyncIdfaceSale) return;
    setIsSyncingIdface(true);
    try {
      const res = await onSyncIdfaceSale(activeSale.id, true);
      setIdfaceOverride(null);
      onShowToast?.(
        res.updatedSalesCount > 0 || res.updatedClientsCount > 0
          ? 'Status IDface atualizado!'
          : 'Contrato IDface sincronizado.'
      );
    } catch (err: any) {
      onShowToast?.(err?.message || 'Erro ao sincronizar status IDface.', 'error');
    } finally {
      setIsSyncingIdface(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0E1014] border border-[#23272F] rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col text-zinc-100 max-h-[92vh]">
        {/* Header */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-[#121418] via-[#0E1014] to-[#0E1014] border-b border-[#23272F] flex items-start justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/[0.08] border border-white/[0.15] text-[#E5E7EB] flex items-center justify-center shrink-0">
              <Link2 size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-white/[0.08] text-[#E5E7EB] border border-white/[0.15]">
                  Assinatura Eletrônica
                </span>
                <span className="text-[10px] text-zinc-400 font-mono">
                  CT-{(activeSale.id || '').substring(0, 8).toUpperCase()}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-black tracking-tight mt-1 text-white">
                Link de Assinatura do Cliente
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-[#23272F] text-zinc-300 flex items-center justify-center transition-all cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Informações da Operação */}
        <div className="p-5 sm:p-6 space-y-5 text-xs overflow-y-auto">
          <div className="p-4 rounded-2xl bg-[#000000] border border-[#23272F] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] text-zinc-500 font-bold uppercase block">Comprador</span>
              <strong className="text-sm font-bold text-white uppercase block truncate">
                {activeSale.client}
              </strong>
              <span className="text-[10px] text-zinc-400 block mt-0.5 truncate">
                {activeSale.productName}
                {activeSale.productImei ? ` • IMEI ${activeSale.productImei}` : ''} •{' '}
                {money(activeSale.total)}
              </span>
            </div>

            <div className="text-right shrink-0">
              <span className="text-[10px] text-zinc-500 font-bold uppercase block">Status</span>
              {isSigned ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/30">
                  <ShieldCheck size={12} />
                  Assinado
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#E5E7EB] bg-white/[0.08] px-2.5 py-1 rounded-full border border-white/[0.15]">
                  <PenTool size={11} />
                  Pendente
                </span>
              )}
            </div>
          </div>

          {isSigned && sigImg && (
            <div className="p-3.5 rounded-2xl bg-[#000000] border border-emerald-500/25 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  Assinatura Capturada do Cliente
                </span>
                <span className="text-[10px] text-zinc-400">
                  {activeSale.signature?.signedAtFormatted ||
                    (activeSale.signedAt ? new Date(activeSale.signedAt).toLocaleString('pt-BR') : '')}
                </span>
              </div>
              <div className="bg-white rounded-xl p-2.5 flex items-center justify-center border border-zinc-200">
                <img
                  src={sigImg}
                  alt={`Assinatura de ${activeSale.client}`}
                  className="max-h-16 max-w-full object-contain filter contrast-125"
                />
              </div>
            </div>
          )}

          {/* Contrato Eletrônico IDface */}
          {onGenerateIdfaceContract && (
            <div className="p-4 rounded-2xl bg-[#000000] border border-[#23272F] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-zinc-200 shrink-0">
                    <FileSignature size={15} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase tracking-wider text-white block">
                      Contrato IDface
                    </span>
                    <span className="text-[10px] text-zinc-400 block truncate">
                      {hasConcludedCadastro
                        ? 'Pré-cadastro IDface verificado será vinculado'
                        : 'Envia dados do signatário + HTML limpo'}
                    </span>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider border shrink-0 ${
                    idfaceStatusMeta.tone === 'success'
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : idfaceStatusMeta.tone === 'warning'
                      ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                      : idfaceStatusMeta.tone === 'danger'
                      ? 'bg-red-500/10 text-red-400 border-red-500/30'
                      : 'bg-white/[0.06] text-zinc-300 border-white/[0.12]'
                  }`}
                >
                  {idfaceStatusMeta.label}
                </span>
              </div>

              {idfaceLink && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={idfaceLink}
                      className="w-full h-10 bg-[#0E1014] border border-[#23272F] rounded-xl px-3 font-mono text-[11px] text-[#E5E7EB] outline-none select-all"
                    />
                    <button
                      type="button"
                      onClick={handleCopyIdfaceLink}
                      className="h-10 px-3 rounded-xl bg-[#121418] hover:bg-white/[0.1] border border-[#23272F] text-white font-bold text-[11px] uppercase tracking-wider flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                    >
                      {copiedIdface ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                      <span>{copiedIdface ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={idfaceWhatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <MessageCircle size={13} />
                      <span>WhatsApp IDface</span>
                    </a>
                    <a
                      href={idfaceLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 rounded-xl bg-[#121418] hover:bg-white/[0.08] border border-[#23272F] text-zinc-200 font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ExternalLink size={13} />
                      <span>Abrir IDface</span>
                    </a>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isGeneratingIdface}
                  onClick={handleGenerateIdface}
                  className="flex-1 h-10 px-3 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] hover:brightness-95 text-[#000000] font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                >
                  <FileSignature size={14} />
                  <span>
                    {isGeneratingIdface
                      ? 'Gerando IDface...'
                      : idfaceLink
                      ? 'Gerar Novo Link IDface'
                      : 'Gerar Contrato IDface'}
                  </span>
                </button>

                {activeSale.idfaceContratoId && onSyncIdfaceSale && (
                  <button
                    type="button"
                    disabled={isSyncingIdface}
                    onClick={handleSyncIdface}
                    className="h-10 px-3.5 rounded-xl bg-[#121418] hover:bg-white/[0.08] border border-[#23272F] text-zinc-200 font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    title="Consultar status atualizado na API IDface"
                  >
                    <RefreshCw size={13} className={isSyncingIdface ? 'animate-spin' : ''} />
                    <span>Sincronizar</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Seletor de Link quando rodando no domínio privado de desenvolvimento */}
          {inDevPreview && (
            <div className="p-3 rounded-2xl bg-white/[0.04] border border-[#23272F] space-y-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLinkMode('public')}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    linkMode === 'public'
                      ? 'bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] shadow'
                      : 'bg-[#000000] text-zinc-300 hover:text-white border border-[#23272F]'
                  }`}
                >
                  Link Público (Cliente)
                </button>
                <button
                  type="button"
                  onClick={() => setLinkMode('preview')}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    linkMode === 'preview'
                      ? 'bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] shadow'
                      : 'bg-[#000000] text-zinc-300 hover:text-white border border-[#23272F]'
                  }`}
                >
                  Link de Teste (Seu Navegador)
                </button>
              </div>
              <p className="text-[10px] text-zinc-300 leading-relaxed">
                {linkMode === 'public'
                  ? 'Use o Link Público para enviar ao cliente no WhatsApp (lembre-se de compartilhar/publicar o app no AI Studio para manter a versão mais recente ativa no link público).'
                  : 'Use o Link de Teste apenas neste mesmo navegador onde você está logado no AI Studio.'}
              </p>
            </div>
          )}

          {/* Campo com o Link Exato do Sistema */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">
              Link Único de Assinatura Direta (Nexus)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={signingUrl}
                className="w-full h-11 bg-[#000000] border border-[#23272F] rounded-xl px-3 font-mono text-[11px] text-[#E5E7EB] outline-none select-all"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="h-11 px-4 rounded-xl bg-[#121418] hover:bg-white/[0.1] border border-[#23272F] text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              >
                {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                <span>{copied ? 'Copiado!' : 'Copiar'}</span>
              </button>
            </div>
            <p className="text-[10px] text-zinc-500 leading-relaxed">
              O cliente pode abrir este link direto em qualquer celular ou computador para assinar com o dedo ou mouse. Não exige login do sistema.
            </p>
          </div>

          {/* Botões de Ação Rápida */}
          <div className="space-y-2 pt-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 active:scale-[0.98] transition-all cursor-pointer"
            >
              <MessageCircle size={16} />
              <span>Enviar Link Nexus pelo WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSignOnDevice(activeSale);
              }}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] hover:brightness-95 text-[#000000] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(255,255,255,0.14)] active:scale-[0.98] transition-all cursor-pointer"
            >
              <PenTool size={15} />
              <span>Assinar Agora no Aparelho (Presencial)</span>
            </button>

            <a
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 rounded-2xl bg-[#121418] hover:bg-white/[0.08] text-zinc-200 border border-[#23272F] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ExternalLink size={14} />
              <span>Abrir Link em Nova Aba</span>
            </a>

            {isSigned && onViewAudit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewAudit(activeSale);
                }}
                className="w-full py-3 rounded-2xl bg-[#121418] hover:bg-white/[0.08] text-emerald-400 border border-emerald-500/25 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShieldCheck size={15} />
                <span>Ver Certificado & Auditoria Jurídica</span>
              </button>
            )}

            {isSigned && onResetSignature && (
              <button
                type="button"
                onClick={() => onResetSignature(activeSale)}
                className="w-full py-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] text-[#E5E7EB] border border-[#23272F] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw size={15} />
                <span>Refazer Assinatura (Liberar Novo Aceite)</span>
              </button>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#000000]/60 border-t border-[#23272F] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl text-zinc-400 hover:text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};

