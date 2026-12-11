import { useState } from 'react';
import {
  BadgeDollarSign,
  Calculator,
  Check,
  Copy,
  CreditCard,
  Download,
  MessageCircle,
  Plus,
  Share2,
  Zap,
} from 'lucide-react';
import { Product } from '../../types';
import {
  buildCrediarioSimulationText,
  buildCreditCardSimulationText,
  roundWholeBRL,
} from '../../lib/billingMessage';
import { formatLocalDateBR, getLocalDateString } from '../../lib/dateUtils';

interface SimulationViewProps {
  products: Product[];
  simSelectedProductId: string;
  simProductName: string;
  setSimProductName: (val: string) => void;
  simCashPrice: number;
  simDownPayment: number;
  simValue: number;
  setSimValue: (val: number) => void;
  setSimCashPrice: (val: number) => void;
  simPmt: string;
  simRate: number;
  setSimRate: (val: number) => void;
  simInstallments: number;
  setSimInstallments: (val: number) => void;
  setIsEditingPmt: (val: boolean) => void;
  onSelectProductForSim: (productId: string) => void;
  onSimCashPriceChange: (val: number) => void;
  onSimDownPaymentChange: (val: number) => void;
  onSimPmtChange: (val: string) => void;
  onDownloadSimulationPDF: () => void;
  onShareSimulationWhatsApp: () => void;
  onLaunchSaleFromSim: () => void;
  onShowToast?: (msg: string, type?: 'success' | 'error') => void;
  money: (val: number) => string;
}

type SimulationMode = 'credit_card' | 'crediario';

function formatBRLAmount(value: number): string {
  return Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatPct(value: number): string {
  return Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function SimulationView({
  products,
  simSelectedProductId,
  simProductName,
  setSimProductName,
  simCashPrice,
  simDownPayment,
  simValue,
  setSimValue,
  setSimCashPrice,
  simPmt,
  simRate,
  setSimRate,
  simInstallments,
  setSimInstallments,
  setIsEditingPmt,
  onSelectProductForSim,
  onSimCashPriceChange,
  onSimDownPaymentChange,
  onSimPmtChange,
  onDownloadSimulationPDF,
  onShareSimulationWhatsApp,
  onLaunchSaleFromSim,
  onShowToast,
  money,
}: SimulationViewProps) {
  const [mode, setMode] = useState<SimulationMode>('credit_card');

  // Estado específico do modo Cartão de Crédito (Link de Pagamento)
  const [cardGrossTotal, setCardGrossTotal] = useState<number>(0);
  const [cardInstallments, setCardInstallments] = useState<number>(12);
  const [copiedCrediario, setCopiedCrediario] = useState<boolean>(false);
  const [copiedCreditCard, setCopiedCreditCard] = useState<boolean>(false);

  // Somente aparelhos disponíveis no estoque
  const availableProducts = products.filter((p) => {
    const qty = p.quantity !== undefined ? p.quantity : p.status === 'Disponivel' ? 1 : 0;
    return qty > 0 && p.status !== 'Vendido';
  });

  // Cálculos do modo Crediário (juros compostos)
  const i = simRate / 100;
  const n = simInstallments > 0 ? simInstallments : 1;
  const pv = simValue > 0 ? simValue : 0;
  const denominator = Math.pow(1 + i, n) - 1;
  const rawPmt =
    i === 0 || denominator <= 0
      ? n > 0
        ? pv / n
        : 0
      : (pv * (i * Math.pow(1 + i, n))) / denominator;
  const safeRawPmt = Number.isFinite(rawPmt) && !Number.isNaN(rawPmt) ? rawPmt : 0;
  const pmt = roundWholeBRL(safeRawPmt);
  const roundedDownPayment = roundWholeBRL(simDownPayment);
  const totalInstallments = pmt * n;
  const totalPrazo = totalInstallments + roundedDownPayment;
  const effectiveCash = roundWholeBRL(simCashPrice > 0 ? simCashPrice : pv + roundedDownPayment);
  const diffVal = totalPrazo - effectiveCash;
  const diffPct = effectiveCash > 0 ? ((diffVal / effectiveCash) * 100).toFixed(1) : '0.0';

  const todayStr = formatLocalDateBR(getLocalDateString());

  const handleCopyCrediarioSimulation = async () => {
    const text = buildCrediarioSimulationText({
      productName: simProductName,
      cashPrice: simCashPrice,
      downPayment: simDownPayment,
      principalValue: simValue,
      rate: simRate,
      installmentsCount: simInstallments,
      dateStr: todayStr,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedCrediario(true);
      onShowToast?.('Simulação de Crediário copiada!');
      window.setTimeout(() => setCopiedCrediario(false), 2500);
    } else {
      onShowToast?.('Não foi possível copiar automaticamente.', 'error');
    }
  };

  // Cálculos do modo Cartão de Crédito (Link de Pagamento)
  const cashPrice = Math.max(0, Number(simCashPrice) || 0);
  const downPayment = Math.max(0, Number(simDownPayment) || 0);
  const grossCardTotal = Math.max(0, Number(cardGrossTotal) || 0);
  const cardParcelasCount = Math.min(18, Math.max(1, Number(cardInstallments) || 1));
  const cardInstallmentValue =
    cardParcelasCount > 0 ? Math.round((grossCardTotal / cardParcelasCount) * 100) / 100 : 0;
  const cardTotalPrazo = Math.round((downPayment + grossCardTotal) * 100) / 100;
  const hasCardBase = grossCardTotal > 0 || downPayment > 0;
  const cardIncreaseReais = hasCardBase ? Math.round((cardTotalPrazo - cashPrice) * 100) / 100 : 0;
  const cardIncreasePct =
    hasCardBase && cashPrice > 0 ? (cardIncreaseReais / cashPrice) * 100 : 0;

  const increasePrefix = cardIncreaseReais >= 0 ? '+' : '-';
  const creditCardCopyText = buildCreditCardSimulationText({
    productName: simProductName,
    cashPrice,
    downPayment,
    grossCardTotal,
    installmentsCount: cardParcelasCount,
    dateStr: todayStr,
  });

  const handleCopyCreditCardSimulation = async () => {
    const ok = await copyTextToClipboard(creditCardCopyText);
    if (ok) {
      setCopiedCreditCard(true);
      onShowToast?.('Simulação copiada para a área de transferência!');
      window.setTimeout(() => setCopiedCreditCard(false), 2500);
    } else {
      onShowToast?.('Não foi possível copiar automaticamente.', 'error');
    }
  };

  const handleShareCreditCardWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(creditCardCopyText)}`, '_blank');
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6 animate-view-enter">
      {/* Header + Seletor de Modo */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">Simulador Financeiro</h1>
          <p className="text-xs sm:text-[13px] text-zinc-400 mt-0.5">
            {mode === 'credit_card'
              ? 'Simulação direta para link de pagamento no cartão de crédito (1x a 18x)'
              : 'Calcule planos no crediário, simule juros compostos e gere propostas'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center p-1 rounded-xl bg-[#121215] border border-white/[0.10] w-full lg:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setMode('credit_card')}
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'credit_card'
                ? 'bg-white text-[#09090B]'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <CreditCard size={13} />
            <span>Cartão de Crédito</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('crediario')}
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'crediario'
                ? 'bg-white text-[#09090B]'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Calculator size={13} />
            <span>Crediário</span>
          </button>
        </div>
      </div>

      {mode === 'credit_card' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Parâmetros de Entrada — Cartão de Crédito (Link de Pagamento) */}
          <div className="xl:col-span-5 bg-[#121215] border border-white/[0.10] rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex items-center gap-3 pb-3.5 border-b border-white/[0.08]">
              <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.12] text-zinc-100 flex items-center justify-center shrink-0">
                <CreditCard size={17} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">Link de Pagamento · Cartão</h2>
                <p className="text-[11px] text-zinc-400">Informe o aparelho, à vista, entrada e bruto do cartão</p>
              </div>
            </div>

            {/* Produto / Aparelho */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-300 flex items-center justify-between">
                <span>Produto / Aparelho (Estoque)</span>
                <span className="text-[11px] text-zinc-400">
                  {availableProducts.length}{' '}
                  {availableProducts.length === 1 ? 'disponível' : 'disponíveis'}
                </span>
              </label>
              <select
                value={simSelectedProductId}
                onChange={(e) => onSelectProductForSim(e.target.value)}
                className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-xs sm:text-sm text-white outline-none transition-colors [color-scheme:dark]"
              >
                <option value="">Digitar modelo manualmente...</option>
                {availableProducts.map((p) => {
                  const qty = p.quantity !== undefined ? p.quantity : 1;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} — À Vista: {money(p.sale)} ({qty} un.)
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-300">Modelo do Aparelho</label>
              <input
                type="text"
                value={simProductName}
                onChange={(e) => setSimProductName(e.target.value)}
                placeholder="Ex: iPhone 15 Pro Max 256GB"
                className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
              />
            </div>

            {/* Valor À Vista & Entrada */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-300">Valor À Vista (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={simCashPrice || ''}
                  onChange={(e) => onSimCashPriceChange(Number(e.target.value))}
                  placeholder="0,00"
                  className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-sm font-semibold text-white placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-300">Entrada (R$) · Opcional</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={simDownPayment || ''}
                  onChange={(e) => onSimDownPaymentChange(Number(e.target.value))}
                  placeholder="0,00"
                  className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-sm font-semibold text-zinc-200 placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
                />
              </div>
            </div>

            {/* Valor Bruto Total no Cartão */}
            <div className="p-4 rounded-xl bg-[#09090B] border border-white/[0.14] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-white">
                  Valor Bruto Total no Cartão (R$)
                </label>
                <span className="text-[11px] text-zinc-400">Mercado Pago</span>
              </div>
              <input
                type="number"
                min="0"
                step="0.01"
                value={cardGrossTotal || ''}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setCardGrossTotal(Number.isNaN(val) ? 0 : Math.max(0, val));
                }}
                placeholder="0,00"
                className="h-12 w-full bg-[#121215] border border-white/[0.12] focus:border-white/40 rounded-xl px-4 text-lg font-bold text-white placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
              />
              <p className="text-[11px] text-zinc-400">
                Valor total que será cobrado no link de pagamento do cartão.
              </p>
            </div>

            {/* Número de Parcelas (1x a 18x) */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zinc-300">Número de Parcelas</label>
              <select
                value={cardParcelasCount}
                onChange={(e) => setCardInstallments(Number(e.target.value))}
                className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-sm font-semibold text-white outline-none transition-colors tabular-nums [color-scheme:dark]"
              >
                {Array.from({ length: 18 }, (_, idx) => idx + 1).map((parcelaNum) => (
                  <option key={parcelaNum} value={parcelaNum}>
                    {parcelaNum}x
                    {grossCardTotal > 0
                      ? ` de R$ ${formatBRLAmount(grossCardTotal / parcelaNum)}`
                      : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Painel de Resultados Automáticos e Cópia */}
          <div
            id="simulation-content"
            className="xl:col-span-7 bg-[#121215] border border-white/[0.12] rounded-2xl p-5 sm:p-7 flex flex-col gap-5"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.08]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <span>Simulação de Cartão de Crédito</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{todayStr}</span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-white mt-1 truncate">
                  {simProductName.trim() || 'Simulação de Pagamento no Link'}
                </h2>
              </div>
              <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.12] text-zinc-200 flex items-center justify-center shrink-0">
                <CreditCard size={18} />
              </div>
            </div>

            {/* 3 Cards de Cálculo Automático */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-xl bg-[#09090B] border border-white/[0.12] flex flex-col justify-between gap-2.5">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 block mb-1">
                    Parcela no Cartão ({cardParcelasCount}x)
                  </span>
                  <strong className="text-xl sm:text-2xl font-bold text-white tabular-nums tracking-tight block">
                    {money(cardInstallmentValue)}
                  </strong>
                </div>
                <span className="text-[11px] text-zinc-400 pt-2 border-t border-white/[0.08] tabular-nums">
                  Bruto cartão: {money(grossCardTotal)}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-[#09090B] border border-white/[0.22] flex flex-col justify-between gap-2.5">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200 block mb-1">
                    Total a Prazo (Cliente)
                  </span>
                  <strong className="text-xl sm:text-2xl font-bold text-white tabular-nums tracking-tight block">
                    {money(cardTotalPrazo)}
                  </strong>
                </div>
                <span className="text-[11px] text-zinc-300 pt-2 border-t border-white/[0.08] tabular-nums">
                  {downPayment > 0
                    ? `Entrada ${money(downPayment)} + Cartão`
                    : 'Sem entrada no ato'}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-[#09090B] border border-white/[0.12] flex flex-col justify-between gap-2.5">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 block mb-1">
                    Acréscimo no Parcelamento
                  </span>
                  <strong className="text-xl sm:text-2xl font-bold text-white tabular-nums tracking-tight block">
                    {hasCardBase
                      ? `${increasePrefix}${money(Math.abs(cardIncreaseReais))}`
                      : money(0)}
                  </strong>
                </div>
                <span className="text-[11px] text-zinc-400 pt-2 border-t border-white/[0.08] tabular-nums">
                  {hasCardBase
                    ? `${increasePrefix}${formatPct(Math.abs(cardIncreasePct))}% sobre à vista`
                    : '0,00% sobre à vista'}
                </span>
              </div>
            </div>

            {/* Resumo Comparativo */}
            <div className="p-4 rounded-xl bg-[#09090B] border border-white/[0.10] grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div>
                <span className="text-[11px] text-zinc-400 block">Valor À Vista</span>
                <strong className="text-sm font-bold text-white tabular-nums mt-0.5 block">
                  {money(cashPrice)}
                </strong>
              </div>
              <div>
                <span className="text-[11px] text-zinc-400 block">Entrada</span>
                <strong className="text-sm font-bold text-zinc-200 tabular-nums mt-0.5 block">
                  {downPayment > 0 ? money(downPayment) : 'R$ 0,00'}
                </strong>
              </div>
              <div>
                <span className="text-[11px] text-zinc-400 block">Valor no Cartão</span>
                <strong className="text-sm font-bold text-white tabular-nums mt-0.5 block">
                  {money(grossCardTotal)}
                </strong>
              </div>
              <div>
                <span className="text-[11px] text-zinc-400 block">Diferença (%)</span>
                <strong className="text-sm font-bold text-zinc-200 tabular-nums mt-0.5 block">
                  {hasCardBase
                    ? `${increasePrefix}${formatPct(Math.abs(cardIncreasePct))}%`
                    : '0,00%'}
                </strong>
              </div>
            </div>

            {/* Ações: Copiar Simulação + WhatsApp */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 no-print">
              <button
                type="button"
                onClick={handleCopyCreditCardSimulation}
                className="h-11 px-5 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copiedCreditCard ? <Check size={15} strokeWidth={2.5} /> : <Copy size={15} />}
                <span>{copiedCreditCard ? 'Simulação Copiada' : 'Copiar Simulação'}</span>
              </button>
              <button
                type="button"
                onClick={handleShareCreditCardWhatsApp}
                className="h-11 px-5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.12] text-zinc-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <MessageCircle size={15} className="text-zinc-300" />
                <span>WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Painel de Parâmetros — Crediário */}
          <div className="xl:col-span-5 flex flex-col gap-5">
            <div className="bg-[#121215] border border-white/[0.10] rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
              <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-white/[0.06] border border-white/[0.12] text-zinc-100 flex items-center justify-center shrink-0">
                    <Calculator size={17} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">Parâmetros da Proposta</h2>
                    <p className="text-[11px] text-zinc-400">Configure valores, entrada e taxa</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {/* Puxar Produto do Estoque (Somente Disponíveis) */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300 flex items-center justify-between">
                    <span>Importar do Estoque (Opcional)</span>
                    <span className="text-[11px] text-zinc-400">Auto-preenche</span>
                  </label>
                  <select
                    value={simSelectedProductId}
                    onChange={(e) => onSelectProductForSim(e.target.value)}
                    className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-xs sm:text-sm text-white outline-none transition-colors [color-scheme:dark]"
                  >
                    <option value="">Digitar manualmente...</option>
                    {availableProducts.map((p) => {
                      const qty = p.quantity !== undefined ? p.quantity : 1;
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name} — À Vista: {money(p.sale)} (Estoque: {qty})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Nome do Produto */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">Nome do Ativo / Modelo</label>
                  <input
                    type="text"
                    value={simProductName}
                    onChange={(e) => setSimProductName(e.target.value)}
                    className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
                    placeholder="Ex: iPhone 15 Pro Max 256GB"
                  />
                </div>

                {/* Valor À Vista */}
                <div className="p-4 rounded-xl bg-[#09090B] border border-white/[0.12] flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                      <BadgeDollarSign size={14} />
                      Valor À Vista do Produto (R$)
                    </label>
                    <span className="text-[10px] font-medium text-zinc-400">Preço Base</span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    value={simCashPrice || ''}
                    onChange={(e) => onSimCashPriceChange(Number(e.target.value))}
                    className="h-12 bg-[#121215] border border-white/[0.12] rounded-xl px-4 font-bold text-lg text-white outline-none focus:border-white/40 tabular-nums"
                    placeholder="0,00"
                  />
                  <p className="text-[11px] text-zinc-400">
                    Preço unitário de referência para pagamento imediato.
                  </p>
                </div>

                {/* Entrada & Saldo Financiado */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Entrada (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={simDownPayment || ''}
                      onChange={(e) => onSimDownPaymentChange(Number(e.target.value))}
                      className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-sm font-semibold text-white placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
                      placeholder="0,00"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Saldo a Parcelar (PV)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={simValue || ''}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setSimValue(v);
                        if (simCashPrice === 0) setSimCashPrice(v + simDownPayment);
                      }}
                      className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-sm font-semibold text-white placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
                      placeholder="0,00"
                    />
                  </div>
                </div>

                {/* Valor da Parcela (PMT) */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300 flex items-center justify-between">
                    <span>Valor da Parcela (PMT)</span>
                    <span className="text-[11px] text-zinc-400">Recalcula a taxa automaticamente</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      value={simPmt}
                      onFocus={() => setIsEditingPmt(true)}
                      onBlur={() => setIsEditingPmt(false)}
                      onChange={(e) => onSimPmtChange(e.target.value)}
                      className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl pl-3.5 pr-20 text-sm font-bold text-white placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
                      placeholder="0,00"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-medium text-zinc-400 pointer-events-none">
                      BRL/mês
                    </span>
                  </div>
                </div>

                {/* Taxa & Parcelas */}
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Taxa Mensal (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={simRate || ''}
                      onChange={(e) => setSimRate(Number(e.target.value))}
                      className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-sm font-semibold text-white placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
                      placeholder="0.00"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-zinc-300">Nº de Parcelas</label>
                    <input
                      type="number"
                      min="1"
                      value={simInstallments || ''}
                      onChange={(e) => setSimInstallments(Number(e.target.value))}
                      className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-sm font-semibold text-white placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
                      placeholder="12"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Atalhos Rápidos de Taxa */}
            <div className="bg-[#121215] border border-white/[0.10] rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
              <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-2">
                <Zap size={14} className="text-zinc-200" />
                Atalhos Rápidos de Taxa Mensal
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {[0, 2, 3.5, 5].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setSimRate(rate)}
                    className={`h-10 rounded-xl text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                      simRate === rate
                        ? 'bg-white text-[#09090B] border-white font-bold'
                        : 'bg-[#09090B] border-white/[0.10] text-zinc-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {rate === 0 ? '0%' : `${rate}%`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Proposta Gerada — Crediário */}
          <div className="xl:col-span-7 flex flex-col gap-5">
            <div
              id="simulation-content"
              className="bg-[#121215] border border-white/[0.12] rounded-2xl p-5 sm:p-7 flex flex-col gap-5 relative overflow-hidden"
            >
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.08]">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                      Proposta Comercial
                    </span>
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      · {new Date().toLocaleDateString('pt-BR')}
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-white mt-1.5">
                    {simProductName || 'Simulação de Venda Personalizada'}
                  </h2>
                </div>
                <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.12] text-zinc-200 flex items-center justify-center shrink-0">
                  <Zap size={18} />
                </div>
              </div>

              {/* Cards Comparativos */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 sm:p-5 rounded-xl bg-[#09090B] border border-white/[0.12] flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-medium text-zinc-300 block mb-1">Valor À Vista</span>
                    <strong className="text-2xl font-bold text-white block tabular-nums tracking-tight">
                      {money(effectiveCash)}
                    </strong>
                  </div>
                  <span className="text-[11px] text-zinc-400 pt-2 border-t border-white/[0.08]">
                    Pagamento imediato
                  </span>
                </div>

                <div className="p-4 sm:p-5 rounded-xl bg-[#09090B] border border-white/[0.12] flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-medium text-zinc-300 block mb-1">Parcelamento ({n}x)</span>
                    <strong className="text-2xl font-bold text-white block tabular-nums tracking-tight">
                      {money(pmt)}
                    </strong>
                  </div>
                  <span className="text-[11px] text-zinc-400 pt-2 border-t border-white/[0.08]">
                    Valor mensal da parcela
                  </span>
                </div>

                <div className="p-4 sm:p-5 rounded-xl bg-[#09090B] border border-white/[0.22] flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-medium text-zinc-200 block mb-1">Total a Prazo</span>
                    <strong className="text-2xl font-bold text-white block tabular-nums tracking-tight">
                      {money(totalPrazo)}
                    </strong>
                  </div>
                  <span className="text-[11px] text-zinc-300 pt-2 border-t border-white/[0.08] tabular-nums">
                    {diffVal > 0
                      ? `+${money(diffVal)} (+${diffPct}%)`
                      : diffVal === 0
                        ? '0% Juros (Mesmo preço)'
                        : 'Condição com desconto'}
                  </span>
                </div>
              </div>

              {/* Detalhamento */}
              <div className="p-4 sm:p-5 rounded-xl bg-[#09090B] border border-white/[0.10] flex flex-col gap-3">
                <h3 className="text-xs font-semibold text-zinc-300 pb-2 border-b border-white/[0.08]">
                  Demonstrativo Comparativo de Condições
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <span className="text-[11px] text-zinc-400 block">Preço À Vista</span>
                    <strong className="text-sm font-bold text-white tabular-nums">{money(effectiveCash)}</strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-zinc-400 block">Entrada</span>
                    <strong className="text-sm font-bold text-zinc-200 tabular-nums">
                      {roundedDownPayment > 0 ? money(roundedDownPayment) : 'Sem Entrada'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-zinc-400 block">Saldo Parcelado</span>
                    <strong className="text-sm font-bold text-white tabular-nums">{money(roundWholeBRL(pv))}</strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-zinc-400 block">Taxa Aplicada</span>
                    <strong className="text-sm font-bold text-zinc-200 tabular-nums">
                      {simRate.toFixed(2)}% a.m.
                    </strong>
                  </div>
                </div>
              </div>

              {/* Ações */}
              <div className="p-4 rounded-xl bg-[#09090B] border border-white/[0.10] flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white text-[#09090B] flex items-center justify-center shrink-0">
                    <Share2 size={18} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Apresentar Proposta</h4>
                    <p className="text-xs text-zinc-400">Exporte em PDF, envie no WhatsApp ou lance como venda</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCrediarioSimulation}
                    className="h-10 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.12] text-zinc-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedCrediario ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedCrediario ? 'Copiado' : 'Copiar Simulação'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDownloadSimulationPDF}
                    className="h-10 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.12] text-zinc-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download size={14} />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={onShareSimulationWhatsApp}
                    className="h-10 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.12] text-zinc-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MessageCircle size={14} />
                    <span>WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLaunchSaleFromSim}
                    className="h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={14} strokeWidth={2.5} />
                    <span>Lançar Venda</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
