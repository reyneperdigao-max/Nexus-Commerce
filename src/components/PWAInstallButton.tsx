import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    if (variant === 'card') {
      return (
        <div className="p-5 border border-[#23272F] rounded-2xl bg-[#000000]/70 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/apple-touch-icon.png"
              alt="Ícone Nexus Comms"
              className="w-11 h-11 rounded-xl border border-[#23272F] shrink-0"
            />
            <div className="min-w-0">
              <span className="text-sm font-semibold text-white block">Atalho na Tela Inicial (PWA)</span>
              <span className="text-xs text-zinc-400">
                Use o menu do navegador para adicionar o ícone oficial da Nexus Commerce à tela inicial.
              </span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  }

  const handleAction = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="p-5 border border-[#23272F] rounded-2xl bg-[#000000]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/apple-touch-icon.png"
              alt="Ícone Nexus Comms"
              className="w-11 h-11 rounded-xl border border-[#23272F] shrink-0"
            />
            <div className="min-w-0">
              <span className="text-sm font-semibold text-white block">Instalar Aplicativo (Nexus Comms)</span>
              <span className="text-xs text-zinc-400">
                Adicione o atalho oficial à tela inicial do iPhone ou Android para acesso rápido.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAction}
            className="h-10 px-4 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] hover:brightness-95 text-[#000000] font-bold text-xs tracking-tight transition-all shadow-[0_4px_16px_rgba(255,255,255,0.14)] active:scale-95 inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            {isIOS ? <Smartphone size={14} /> : <Download size={14} />}
            <span>{isIOS ? 'Instalar no iPhone' : 'Instalar App'}</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleAction}
          className="h-9 px-2.5 sm:px-3 rounded-lg bg-[#0E1014] border border-[#23272F] hover:border-white/[0.25] hover:bg-[#121418] text-zinc-200 hover:text-white text-xs font-medium transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          title="Instalar aplicativo na tela inicial"
          aria-label="Instalar aplicativo na tela inicial"
        >
          <Download size={14} className="text-[#E5E7EB]" />
          <span className="hidden md:inline">Instalar</span>
        </button>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0E1014] border border-[#23272F] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/apple-touch-icon.png"
                  alt="Ícone Nexus Comms"
                  className="w-12 h-12 rounded-xl border border-[#23272F]"
                />
                <div>
                  <h3 className="text-base font-bold text-white">Instalar Nexus Comms</h3>
                  <p className="text-xs text-zinc-400">Atalho na Tela de Início (iOS)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-8 h-8 rounded-lg bg-white/[0.04] border border-[#23272F] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label="Fechar"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs text-zinc-300 leading-relaxed bg-[#000000] border border-[#23272F] rounded-xl p-4">
              <p className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-white/[0.1] text-white font-bold inline-flex items-center justify-center shrink-0">
                  1
                </span>
                <span>
                  Toque no botão <strong className="text-white inline-flex items-center gap-1">Compartilhar <Share size={12} /></strong> na barra do Safari.
                </span>
              </p>
              <p className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-white/[0.1] text-white font-bold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <span>
                  Role para baixo e toque em <strong className="text-white">Adicionar à Tela de Início</strong>.
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full h-10 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] hover:brightness-95 text-[#000000] font-bold text-xs transition-all cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
