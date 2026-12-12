import React, { useState } from 'react';
import { Sale, Settings } from '../types';
import { X, Copy, Check, MessageCircle, PenTool, ShieldCheck, Link2, ExternalLink, RotateCcw } from 'lucide-react';
import { 
  getSigningLink, 
  getDevPreviewSigningLink, 
  isDevPreviewHost, 
  buildSigningWhatsAppText 
} from '../lib/signatureService';

interface ShareSigningLinkModalProps {
  sale: Sale;
  settings: Settings;
  onClose: () => void;
  onSignOnDevice: (sale: Sale) => void;
  onViewAudit?: (sale: Sale) => void;
  onResetSignature?: (sale: Sale) => void;
}

export const ShareSigningLinkModal: React.FC<ShareSigningLinkModalProps> = ({
  sale,
  settings,
  onClose,
  onSignOnDevice,
  onViewAudit,
  onResetSignature
}) => {
  const [copied, setCopied] = useState(false);
  const inDevPreview = isDevPreviewHost();
  const [linkMode, setLinkMode] = useState<'public' | 'preview'>('public');

  const publicUrl = getSigningLink(sale.id);
  const previewUrl = getDevPreviewSigningLink(sale.id);
  const signingUrl = inDevPreview && linkMode === 'preview' ? previewUrl : publicUrl;

  const sigImg = sale.signatureImage || sale.signature?.signatureImage;
  const isSigned = !!(sigImg || sale.isSigned || sale.signature?.signed);
  const companyName = settings.companyName || 'NEXUS COMMERCE';

  const money = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

  const rawPhone = (sale.clientPhone || '').replace(/\D/g, '');
  const message = buildSigningWhatsAppText(sale.client, companyName, sale.id, signingUrl);
  const encoded = encodeURIComponent(message);
  const whatsappUrl = rawPhone
    ? `https://wa.me/55${rawPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(signingUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = signingUrl;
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
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
                  CT-{(sale.id || '').substring(0, 8).toUpperCase()}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-black tracking-tight mt-1 text-white">
                Link de Assinatura do Cliente
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-[#23272F] text-zinc-300 flex items-center justify-center transition-all cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Informações da Operação */}
        <div className="p-5 sm:p-6 space-y-5 text-xs overflow-y-auto">
          <div className="p-4 rounded-2xl bg-[#000000] border border-[#23272F] flex items-center justify-between">
            <div>
              <span className="text-[10px] text-zinc-500 font-bold uppercase block">Comprador</span>
              <strong className="text-sm font-bold text-white uppercase">{sale.client}</strong>
              <span className="text-[10px] text-zinc-400 block mt-0.5">
                {sale.productName}
                {sale.productImei ? ` • IMEI ${sale.productImei}` : ''} • {money(sale.total)}
              </span>
            </div>

            <div className="text-right">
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
                  {sale.signature?.signedAtFormatted ||
                    (sale.signedAt ? new Date(sale.signedAt).toLocaleString('pt-BR') : '')}
                </span>
              </div>
              <div className="bg-white rounded-xl p-2.5 flex items-center justify-center border border-zinc-200">
                <img
                  src={sigImg}
                  alt={`Assinatura de ${sale.client}`}
                  className="max-h-16 max-w-full object-contain filter contrast-125"
                />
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

          {/* Campo com o Link Exato */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">
              Link Único de Acesso do Cliente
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
              <span>Enviar Link pelo WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => {
                onClose();
                onSignOnDevice(sale);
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
                  onViewAudit(sale);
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
                onClick={() => onResetSignature(sale)}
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
