import { useId } from 'react';
import {
  Settings as SettingsIcon,
  User,
  Eye,
  EyeOff,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
} from 'lucide-react';
import { isSameMonthAndYear, parseDateToMidnight } from '../lib/dateUtils';
import { calculateSaleInvestment } from '../lib/investmentUtils';
import { Product, Sale, Installment, Closing } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

export function LogoEmblem({
  sizeClass = 'w-9 h-9 sm:w-10 sm:h-10',
  tone = 'dark',
}: {
  sizeClass?: string;
  tone?: 'dark' | 'paper';
}) {
  const uid = useId().replace(/:/g, '');
  const silverId = `ncSilver_${uid}`;
  const bgId = `ncBg_${uid}`;

  return (
    <div className={`relative ${sizeClass} flex items-center justify-center shrink-0`}>
      <svg
        viewBox="0 0 100 100"
        className={`w-full h-full ${
          tone === 'paper'
            ? 'drop-shadow-[0_2px_6px_rgba(0,0,0,0.22)]'
            : 'drop-shadow-[0_4px_14px_rgba(255,255,255,0.14)]'
        }`}
      >
        <defs>
          <linearGradient id={silverId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={tone === 'paper' ? '#E4E4E7' : '#FFFFFF'} />
            <stop offset="50%" stopColor={tone === 'paper' ? '#A1A1AA' : '#D1D5DB'} />
            <stop offset="100%" stopColor={tone === 'paper' ? '#3F3F46' : '#6B7280'} />
          </linearGradient>
          <radialGradient id={bgId} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#1B1F27" />
            <stop offset="55%" stopColor="#090B0E" />
            <stop offset="100%" stopColor="#000000" />
          </radialGradient>
        </defs>
        <polygon
          points="50,3 93,26 93,74 50,97 7,74 7,26"
          fill={`url(#${bgId})`}
          stroke={`url(#${silverId})`}
          strokeWidth={tone === 'paper' ? '5' : '4'}
          strokeLinejoin="round"
        />
        <polygon
          points="50,11 86,30.5 86,69.5 50,89 14,69.5 14,30.5"
          fill="none"
          stroke={tone === 'paper' ? 'rgba(228,228,231,0.35)' : 'rgba(255,255,255,0.14)'}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>
      <span className="absolute text-xs sm:text-[13px] font-extrabold tracking-tight bg-gradient-to-b from-[#FFFFFF] via-[#E5E7EB] to-[#9CA3AF] bg-clip-text text-transparent select-none">
        NC
      </span>
    </div>
  );
}

export function Logo({ className = '', showText = true }: { className?: string; showText?: boolean }) {
  return (
    <div className={`flex items-center gap-3 ${className} overflow-hidden`}>
      <LogoEmblem />
      {showText && (
        <div className="flex flex-col min-w-0">
          <h2 className="text-sm sm:text-[15px] font-bold text-white tracking-tight leading-tight shrink-0 whitespace-nowrap">
            Nexus <span className="text-zinc-400 font-semibold">Commerce</span>
          </h2>
          <span className="text-[10px] text-[#9CA3AF] font-medium tracking-wide shrink-0 whitespace-nowrap mt-0.5">
            Gestão Financeira
          </span>
        </div>
      )}
    </div>
  );
}

export function Topbar({
  onOpenSettings,
  onOpenMobileMenu,
  onToggleDesktopSidebar,
  desktopSidebarOpen,
  viewTitle,
  profilePhoto,
  userName,
  hideDashboardValues = false,
  onToggleHideDashboardValues,
  onQuickNewSale,
}: {
  onOpenSettings: () => void;
  onOpenMobileMenu: () => void;
  onToggleDesktopSidebar: () => void;
  desktopSidebarOpen: boolean;
  viewTitle: string;
  profilePhoto?: string;
  userName?: string;
  hideDashboardValues?: boolean;
  onToggleHideDashboardValues?: () => void;
  onQuickNewSale?: () => void;
}) {
  return (
    <header className="h-14 sm:h-16 bg-[#09090B]/90 backdrop-blur-xl border-b border-white/[0.08] px-3 sm:px-8 flex items-center justify-between sticky top-0 z-40">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {/* Mobile sidebar trigger (circular profile avatar) */}
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="sm:hidden w-9 h-9 rounded-full bg-[#12151B] border border-white/[0.18] hover:border-white/35 flex items-center justify-center text-zinc-300 hover:text-white active:scale-95 transition-all cursor-pointer shrink-0 overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
          aria-label="Abrir menu"
          title="Abrir menu"
        >
          {profilePhoto ? (
            <img
              src={profilePhoto}
              alt={userName || 'Perfil'}
              className="w-full h-full object-cover"
            />
          ) : (
            <User size={16} className="text-zinc-300" />
          )}
        </button>

        {/* Desktop sidebar toggle */}
        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          className="hidden sm:flex w-9 h-9 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] items-center justify-center text-zinc-400 hover:text-zinc-100 hover:border-white/[0.15] transition-all cursor-pointer shrink-0"
          title={desktopSidebarOpen ? 'Recolher Menu Lateral' : 'Exibir Menu Lateral'}
          aria-label={desktopSidebarOpen ? 'Recolher Menu Lateral' : 'Exibir Menu Lateral'}
        >
          {desktopSidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden lg:inline text-zinc-500 font-medium whitespace-nowrap">Nexus Commerce</span>
          <span className="hidden lg:inline text-zinc-600" aria-hidden="true">
            /
          </span>
          <h2 className="text-sm sm:text-[15px] font-semibold text-zinc-100 tracking-tight truncate">
            {viewTitle}
          </h2>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <PWAInstallButton variant="compact" />
        {onQuickNewSale && (
          <button
            type="button"
            onClick={onQuickNewSale}
            className="hidden md:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] hover:brightness-95 font-bold text-xs tracking-tight transition-all cursor-pointer whitespace-nowrap shadow-[0_4px_16px_rgba(255,255,255,0.14)] active:scale-95"
          >
            <Plus size={14} strokeWidth={2.5} />
            <span>Nova Operação</span>
          </button>
        )}

        {onToggleHideDashboardValues && (
          <button
            type="button"
            onClick={onToggleHideDashboardValues}
            className={`h-9 px-2.5 sm:px-3 border rounded-lg flex items-center gap-2 text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
              hideDashboardValues
                ? 'bg-white/[0.1] border-white/[0.25] text-white'
                : 'bg-[#0E1014] border-[#23272F] hover:border-white/[0.2] hover:bg-[#121418] text-zinc-300 hover:text-white'
            }`}
            title={hideDashboardValues ? 'Exibir valores financeiros' : 'Ocultar valores financeiros'}
            aria-label={hideDashboardValues ? 'Exibir valores financeiros' : 'Ocultar valores financeiros'}
          >
            {hideDashboardValues ? <EyeOff size={15} /> : <Eye size={15} />}
            <span className="hidden md:inline">{hideDashboardValues ? 'Oculto' : 'Privacidade'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          className="w-9 h-9 bg-[#0E1014] border border-[#23272F] hover:border-white/[0.25] hover:bg-[#121418] rounded-lg flex items-center justify-center text-zinc-300 hover:text-white transition-all group cursor-pointer"
          title="Configurações do Sistema"
          aria-label="Configurações do Sistema"
        >
          <SettingsIcon size={16} className="group-hover:rotate-45 transition-transform duration-300" />
        </button>
      </div>
    </header>
  );
}

export function DashboardStats({
  sales,
  installments,
  closings = [],
  onNavigate,
  hideValues = false,
}: {
  products?: Product[];
  sales: Sale[];
  installments: Installment[];
  closings?: Closing[];
  onNavigate: (view: string, filter?: string) => void;
  hideValues?: boolean;
}) {
  const money = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);
  const displayMoney = (val: number) => (hideValues ? 'R$ ••••••' : money(val));
  const displayCount = (count: number, singular: string, plural: string) =>
    hideValues ? `•• ${plural}` : `${count} ${count === 1 ? singular : plural}`;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const lastClosingDate =
    closings.length > 0
      ? closings.reduce((latest, c) => (c.closedAt > latest ? c.closedAt : latest), '')
      : '';

  const isAfterLastClosing = (dateStr?: string) => {
    if (!lastClosingDate) return true;
    if (!dateStr) return false;
    const itemTime = parseDateToMidnight(dateStr).getTime();
    const closingTime = new Date(lastClosingDate).getTime();
    if (isNaN(itemTime) || isNaN(closingTime)) return false;
    return itemTime > closingTime;
  };

  // Filtra apenas parcelas vinculadas a contratos válidos
  const validSaleIds = new Set(sales.map((s) => s.id));
  const validInstallments = installments.filter((i) => validSaleIds.has(i.saleId));

  // Identifica vendas ativas (com saldo/parcelas pendentes)
  const activeContracts = sales.filter((s) => {
    const sInsts = validInstallments.filter((i) => i.saleId === s.id);
    const isFullyPaid =
      s.status === 'Liquidada' || (sInsts.length > 0 && sInsts.every((i) => i.status === 'Pago'));
    return !isFullyPaid;
  });

  // 1) Valor Investido com abatimento proporcional por parcela paga / entrada / amortização
  const installmentsBySaleId = new Map<string, Installment[]>();
  validInstallments.forEach((inst) => {
    const list = installmentsBySaleId.get(inst.saleId) || [];
    list.push(inst);
    installmentsBySaleId.set(inst.saleId, list);
  });

  const costedSales = sales.filter((s) => Number(s.costPrice) > 0);
  let totalRemainingInvested = 0;
  let activeCostedCount = 0;

  costedSales.forEach((s) => {
    const sInsts = installmentsBySaleId.get(s.id) || [];
    const summary = calculateSaleInvestment(s, sInsts);
    totalRemainingInvested += summary.remainingInvested;
    if (!summary.isFullyPaid && summary.remainingInvested > 0) {
      activeCostedCount += 1;
    }
  });

  totalRemainingInvested = Number(totalRemainingInvested.toFixed(2));

  // 2) Faturamento Realizado no ciclo & Recebíveis futuros
  const getSaleUpfrontInflow = (s: Sale) =>
    s.saleType === 'pix' || s.saleType === 'credit_card'
      ? Math.max(0, Number(s.total) || Number(s.downPayment) || 0)
      : Math.max(0, Number(s.downPayment) || 0);

  const monthlyDownPayments = sales
    .filter((s) => isSameMonthAndYear(s.createdAt || s.date) && isAfterLastClosing(s.createdAt || s.date))
    .reduce((acc, s) => acc + getSaleUpfrontInflow(s), 0);

  const monthlyPaidInstallments = validInstallments
    .filter(
      (i) => i.status === 'Pago' && isSameMonthAndYear(i.paidAt || i.dueDate) && isAfterLastClosing(i.paidAt || i.dueDate)
    )
    .reduce((acc, i) => acc + (Number(i.value) || 0), 0);

  const currentProfit = Number((monthlyDownPayments + monthlyPaidInstallments).toFixed(2));
  const pendingInstallments = validInstallments.filter((i) => i.status === 'Pendente');
  const receivablesValue = Number(
    pendingInstallments.reduce((acc, i) => acc + (Number(i.value) || 0), 0).toFixed(2)
  );

  // 3) Indicadores de Adimplência, Vence Hoje e Atrasados
  const paidCount = validInstallments.filter((i) => i.status === 'Pago').length;
  const overdueInstallments = pendingInstallments.filter((i) => {
    const dueDate = parseDateToMidnight(i.dueDate);
    return dueDate.getTime() < today.getTime();
  });
  const overdueCount = overdueInstallments.length;
  const overdueAmount = overdueInstallments.reduce((acc, i) => acc + (Number(i.value) || 0), 0);

  const totalRelevantPoints = paidCount + overdueCount;
  const healthRate = totalRelevantPoints > 0 ? Number(((paidCount / totalRelevantPoints) * 100).toFixed(1)) : 100;

  const dueTodayInstallments = pendingInstallments.filter((i) => {
    const dueDate = parseDateToMidnight(i.dueDate);
    return dueDate.getTime() === today.getTime();
  });
  const dueTodayCount = dueTodayInstallments.length;
  const dueTodayAmount = dueTodayInstallments.reduce((acc, i) => acc + (Number(i.value) || 0), 0);

  // Sparkline helper

  const getReceivablesTrendPoints = (): number[] => {
    const sortedPending = [...pendingInstallments].sort(
      (a, b) => parseDateToMidnight(a.dueDate).getTime() - parseDateToMidnight(b.dueDate).getTime()
    );
    if (sortedPending.length < 3) {
      return [150, 240, 180, 310, 260, 420, 380, 510];
    }
    return sortedPending.slice(0, 10).map((i) => Number(i.value) || 0);
  };

  const drawSparkline = (points: number[], width = 96, height = 28) => {
    if (points.length < 2) return '';
    const min = Math.min(...points);
    const max = Math.max(...points);
    const range = max - min || 1;
    return points
      .map((p, idx) => {
        const x = (idx / (points.length - 1)) * width;
        const y = height - ((p - min) / range) * (height - 6) - 3;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const drawSparklineArea = (points: number[], width = 96, height = 28) => {
    const linePath = drawSparkline(points, width, height);
    if (!linePath) return '';
    return `${linePath} L ${width.toFixed(1)} ${height.toFixed(1)} L 0 ${height.toFixed(1)} Z`;
  };

  const gaugeRadius = 7;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset = gaugeCircumference - (healthRate / 100) * gaugeCircumference;

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {/* BLOCO PRINCIPAL COMPACTO (HERO EXECUTIVO) */}
      <div className="bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden">
        {/* Topo: Valores a Receber + Sparkline Prata */}
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="w-full px-4 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer group"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium text-zinc-400">Valores a Receber</span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="text-[11px] text-zinc-500 tabular-nums">
                {displayCount(pendingInstallments.length, 'parcela futura', 'parcelas futuras')}
              </span>
            </div>
            <strong className="text-[28px] sm:text-[34px] font-semibold block text-white tracking-tight tabular-nums leading-tight mt-1">
              {displayMoney(receivablesValue)}
            </strong>
          </div>

          <div
            className={`shrink-0 opacity-80 group-hover:opacity-100 transition-opacity duration-200 ${
              hideValues ? 'blur-sm opacity-20 pointer-events-none' : ''
            }`}
          >
            <svg width="96" height="32" viewBox="0 0 96 32" className="overflow-visible">
              <defs>
                <linearGradient id="silver-hero-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={drawSparklineArea(getReceivablesTrendPoints(), 96, 32)} fill="url(#silver-hero-grad)" />
              <path
                d={drawSparkline(getReceivablesTrendPoints(), 96, 32)}
                fill="none"
                stroke="#E4E4E7"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </button>

        {/* Sub-grade 2 Colunas: Capital Investido & Faturamento no Mês */}
        <div className="grid grid-cols-2 border-t border-white/[0.08] divide-x divide-white/[0.08]">
          <button
            type="button"
            onClick={() => onNavigate('clients')}
            className="px-4 py-3.5 sm:px-6 sm:py-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer min-w-0"
            title="Editar valor pago nos aparelhos na aba Clientes"
          >
            <span className="text-[11px] sm:text-xs font-medium text-zinc-400 block">Capital Investido</span>
            <strong className="text-[15px] sm:text-xl font-semibold text-zinc-100 tracking-tight tabular-nums block mt-0.5 truncate">
              {displayMoney(totalRemainingInvested)}
            </strong>
            <span className="text-[11px] text-zinc-500 mt-0.5 block tabular-nums truncate">
              {costedSales.length > 0
                ? displayCount(activeCostedCount, 'ativo em aberto', 'ativos em aberto')
                : 'Definir custo'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-4 py-3.5 sm:px-6 sm:py-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer min-w-0"
            title="Acessar Relatórios Mensais e Fechamento de Caixa"
          >
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] sm:text-xs font-medium text-zinc-400">Faturamento no Mês</span>
              {currentProfit > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/90 shrink-0" aria-hidden="true" />
              )}
            </div>
            <strong className="text-[15px] sm:text-xl font-semibold text-white tracking-tight tabular-nums block mt-0.5 truncate">
              {displayMoney(currentProfit)}
            </strong>
            <span className="text-[11px] text-zinc-500 mt-0.5 block truncate">
              {currentProfit === 0 && lastClosingDate
                ? 'Pós-fechamento'
                : lastClosingDate
                  ? 'Ciclo aberto'
                  : 'Entradas e parcelas'}
            </span>
          </button>
        </div>
      </div>

      {/* MINI-CARDS INDICADORES (2 COLUNAS MOBILE SEM TEXTO CORTADO / 4 COLUNAS DESKTOP) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {/* 1. Adimplência */}
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="bg-[#121215] border border-white/[0.08] hover:border-white/[0.16] hover:bg-[#16161A] rounded-2xl p-3.5 sm:p-4 text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs font-medium text-zinc-400">Adimplência</span>
            <svg
              className={`w-4 h-4 shrink-0 ${hideValues ? 'opacity-25' : ''}`}
              viewBox="0 0 18 18"
              aria-hidden="true"
            >
              <circle cx="9" cy="9" r={gaugeRadius} className="stroke-white/[0.1] fill-none" strokeWidth="2" />
              <circle
                cx="9"
                cy="9"
                r={gaugeRadius}
                className="stroke-zinc-200 fill-none transition-all duration-700 ease-out"
                strokeWidth="2"
                strokeDasharray={gaugeCircumference}
                strokeDashoffset={gaugeOffset}
                strokeLinecap="round"
                style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
              />
            </svg>
          </div>
          <div>
            <strong className="text-lg sm:text-xl font-semibold text-white tabular-nums tracking-tight block leading-none">
              {hideValues ? '•••%' : `${healthRate.toFixed(1)}%`}
            </strong>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 mt-1.5 leading-tight">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  overdueCount === 0 ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span>{overdueCount === 0 ? 'Carteira em dia' : `${paidCount} pagas`}</span>
            </span>
          </div>
        </button>

        {/* 2. Contratos Ativos */}
        <button
          type="button"
          onClick={() => onNavigate('sales', 'Todos')}
          className="bg-[#121215] border border-white/[0.08] hover:border-white/[0.16] hover:bg-[#16161A] rounded-2xl p-3.5 sm:p-4 text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 min-w-0"
        >
          <span className="text-[11px] sm:text-xs font-medium text-zinc-400 block">Contratos Ativos</span>
          <div>
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <strong className="text-lg sm:text-xl font-semibold text-white tabular-nums tracking-tight leading-none">
                {hideValues ? '••' : activeContracts.length}
              </strong>
              <span className="text-xs font-normal text-zinc-400">
                {activeContracts.length === 1 ? 'contrato' : 'contratos'}
              </span>
            </div>
            <span className="text-[11px] text-zinc-500 block mt-1.5 tabular-nums leading-tight">
              de {sales.length} totais
            </span>
          </div>
        </button>

        {/* 3. Vencem Hoje */}
        <button
          type="button"
          onClick={() => onNavigate('sales', 'Hoje')}
          className={`bg-[#121215] border rounded-2xl p-3.5 sm:p-4 text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 min-w-0 ${
            dueTodayCount > 0
              ? 'border-amber-400/25 hover:border-amber-400/45 hover:bg-[#16161A]'
              : 'border-white/[0.08] hover:border-white/[0.16] hover:bg-[#16161A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs font-medium text-zinc-400">Vencem Hoje</span>
            {dueTodayCount > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
            )}
          </div>
          <div>
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <strong className="text-lg sm:text-xl font-semibold text-white tabular-nums tracking-tight leading-none">
                {hideValues ? '••' : dueTodayCount}
              </strong>
              <span className="text-xs font-normal text-zinc-400">
                {dueTodayCount === 1 ? 'parcela' : 'parcelas'}
              </span>
            </div>
            <span
              className={`text-[11px] block mt-1.5 tabular-nums leading-tight ${
                dueTodayCount > 0 ? 'text-amber-300/90 font-medium' : 'text-zinc-500'
              }`}
            >
              {dueTodayCount > 0 ? displayMoney(dueTodayAmount) : 'Sem vencimentos'}
            </span>
          </div>
        </button>

        {/* 4. Em Atraso */}
        <button
          type="button"
          onClick={() => onNavigate('sales', 'Atrasados')}
          className={`bg-[#121215] border rounded-2xl p-3.5 sm:p-4 text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 min-w-0 ${
            overdueCount > 0
              ? 'border-red-500/30 hover:border-red-500/50 hover:bg-[#16161A]'
              : 'border-white/[0.08] hover:border-white/[0.16] hover:bg-[#16161A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] sm:text-xs font-medium text-zinc-400">Em Atraso</span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                overdueCount > 0 ? 'bg-red-400' : 'bg-emerald-400/80'
              }`}
              aria-hidden="true"
            />
          </div>
          <div>
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <strong
                className={`text-lg sm:text-xl font-semibold tabular-nums tracking-tight leading-none ${
                  overdueCount > 0 ? 'text-red-400' : 'text-white'
                }`}
              >
                {hideValues ? '••' : overdueCount}
              </strong>
              <span className="text-xs font-normal text-zinc-400">
                {overdueCount === 1 ? 'parcela' : 'parcelas'}
              </span>
            </div>
            <span
              className={`text-[11px] block mt-1.5 tabular-nums leading-tight ${
                overdueCount > 0 ? 'text-red-400/90 font-medium' : 'text-zinc-500'
              }`}
            >
              {overdueCount > 0 ? displayMoney(overdueAmount) : 'Nenhum atraso'}
            </span>
          </div>
        </button>
      </div>
    </div>
  );
}
