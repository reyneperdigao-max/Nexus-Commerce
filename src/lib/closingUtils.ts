import { Closing, Installment, Sale } from '../types';
import { isSameMonthAndYear, parseDateSafe, parseDateToMidnight } from './dateUtils';
import { calculateSaleInvestment } from './investmentUtils';

export interface CycleFinancialMetrics {
  faturamentoTotal: number;
  entriesTotal: number;
  installmentsTotal: number;
  capitalRecovery: number;
  netProfit: number;
  profitMarginPct: number;
  capitalSharePct: number;
  salesCount: number;
  salesVolume: number;
  averageTicket: number;
  pendingOverdueAmount: number;
  pendingOverdueCount: number;
  cycleSales: Sale[];
  cyclePaidInstallments: Installment[];
  cycleOverdueInstallments: Installment[];
}

export interface ResolvedClosingSummary {
  closing: Closing;
  faturamento: number;
  capitalRecovery: number;
  netProfit: number;
  profitMarginPct: number;
  capitalSharePct: number;
  salesCount: number;
  salesVolume: number;
  averageTicket: number;
  entriesTotal: number;
  installmentsTotal: number;
  pendingOverdueAmount: number;
  pendingOverdueCount: number;
  isLegacySnapshot: boolean;
  cycleSales: Sale[];
  cyclePaidInstallments: Installment[];
}

function toTimestampMs(dateStr?: string | null): number {
  if (!dateStr) return NaN;
  const trimmed = String(dateStr).trim();
  if (!trimmed) return NaN;
  if (trimmed.includes('T')) {
    const ms = new Date(trimmed).getTime();
    if (!isNaN(ms)) return ms;
  }
  const parsed = parseDateSafe(trimmed);
  if (parsed) {
    return new Date(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0, 0).getTime();
  }
  return new Date(trimmed).getTime();
}

function isAfterTimestamp(dateStr: string | undefined, boundaryIso: string): boolean {
  if (!boundaryIso) return true;
  if (!dateStr) return false;
  const itemMs = toTimestampMs(dateStr);
  const boundaryMs = new Date(boundaryIso).getTime();
  if (isNaN(itemMs) || isNaN(boundaryMs)) return false;
  return itemMs > boundaryMs;
}

function buildSaleInstallmentMap(installments: Installment[]): Map<string, Installment[]> {
  const map = new Map<string, Installment[]>();
  installments.forEach((inst) => {
    if (!inst.saleId) return;
    const list = map.get(inst.saleId) || [];
    list.push(inst);
    map.set(inst.saleId, list);
  });
  return map;
}

/**
 * Computes proportional capital recovery (cost amortization) for a single down payment
 * or a single paid installment, matching calculateSaleInvestment in investmentUtils.ts.
 */
function getSalePaymentCapitalRatio(sale: Sale | undefined, saleInstallments: Installment[]): {
  standardRatio: number;
  interestPrincipalRatio: number;
  hasCost: boolean;
} {
  if (!sale) {
    return { standardRatio: 0, interestPrincipalRatio: 0, hasCost: false };
  }
  const cost = Math.max(0, Number(sale.costPrice) || 0);
  if (cost <= 0) {
    return { standardRatio: 0, interestPrincipalRatio: 0, hasCost: false };
  }

  if (sale.isInterestOnly) {
    const amortizedPrincipal = saleInstallments
      .filter(
        (i) =>
          i.status === 'Pago' &&
          (i.productName || '').includes('(Amortização de Principal)')
      )
      .reduce((acc, i) => acc + (Number(i.value) || 0), 0);
    const currentPrincipal = Math.max(0, Number(sale.total) || 0);
    const originalPrincipal = currentPrincipal + amortizedPrincipal;
    const interestPrincipalRatio =
      originalPrincipal > 0 ? Math.max(0, Math.min(1, cost / originalPrincipal)) : 0;

    return {
      standardRatio: interestPrincipalRatio,
      interestPrincipalRatio,
      hasCost: true,
    };
  }

  const downPayment = Math.max(0, Number(sale.downPayment) || 0);
  const totalInstOriginal = saleInstallments.reduce(
    (acc, i) => acc + (Number(i.originalValue ?? i.value) || 0),
    0
  );
  const effectiveTotal =
    totalInstOriginal + downPayment > 0
      ? totalInstOriginal + downPayment
      : Math.max(0, Number(sale.total) || 0);

  const standardRatio = effectiveTotal > 0 ? Math.max(0, Math.min(1, cost / effectiveTotal)) : 0;

  return {
    standardRatio,
    interestPrincipalRatio: standardRatio,
    hasCost: true,
  };
}

function getSaleUpfrontCashflow(sale: Sale): number {
  if (sale.saleType === 'pix' || sale.saleType === 'credit_card') {
    return Math.max(0, Number(sale.total) || Number(sale.downPayment) || 0);
  }
  return Math.max(0, Number(sale.downPayment) || 0);
}

function computeCapitalRecoveryForCashflows(
  downPaymentSales: Sale[],
  paidInstallments: Installment[],
  salesById: Map<string, Sale>,
  installmentsBySaleId: Map<string, Installment[]>
): number {
  let capitalRecovery = 0;

  downPaymentSales.forEach((sale) => {
    const dp = getSaleUpfrontCashflow(sale);
    if (dp <= 0) return;
    const sInsts = installmentsBySaleId.get(sale.id) || [];
    const ratios = getSalePaymentCapitalRatio(sale, sInsts);
    if (!ratios.hasCost) return;
    capitalRecovery += dp * ratios.standardRatio;
  });

  paidInstallments.forEach((inst) => {
    const paidVal = Math.max(0, Number(inst.value) || 0);
    if (paidVal <= 0) return;
    const sale = salesById.get(inst.saleId);
    if (!sale) return;

    const sInsts = installmentsBySaleId.get(sale.id) || [];
    const ratios = getSalePaymentCapitalRatio(sale, sInsts);
    if (!ratios.hasCost) return;

    if (sale.isInterestOnly) {
      const isAmortization = (inst.productName || '').includes('(Amortização de Principal)');
      if (isAmortization) {
        capitalRecovery += paidVal * ratios.interestPrincipalRatio;
      }
      // Regular monthly interest payment is 100% realized profit (0 capital amortization)
    } else {
      const baseVal = Math.max(0, Number(inst.originalValue ?? inst.value) || paidVal);
      const capPart = Math.min(paidVal, baseVal * ratios.standardRatio);
      capitalRecovery += capPart;
    }
  });

  return Number(capitalRecovery.toFixed(2));
}

/**
 * Computes complete financial metrics for the currently open register cycle.
 */
export function computeOpenCycleMetrics(
  sales: Sale[],
  installments: Installment[],
  lastClosingDate: string,
  referenceDate: Date = new Date(),
  options?: { treatFullMonthAsEnded?: boolean }
): CycleFinancialMetrics {
  const validSaleIds = new Set(sales.map((s) => s.id));
  const salesById = new Map(sales.map((s) => [s.id, s]));
  const validInstallments = installments.filter((i) => !i.saleId || validSaleIds.has(i.saleId));
  const installmentsBySaleId = buildSaleInstallmentMap(validInstallments);

  const cycleSales = sales.filter(
    (s) =>
      isSameMonthAndYear(s.createdAt || s.date, referenceDate) &&
      isAfterTimestamp(s.createdAt || s.date, lastClosingDate)
  );

  const entriesTotal = Number(
    cycleSales.reduce((acc, s) => acc + getSaleUpfrontCashflow(s), 0).toFixed(2)
  );

  const cyclePaidInstallments = validInstallments.filter(
    (i) =>
      i.status === 'Pago' &&
      isSameMonthAndYear(i.paidAt || i.dueDate, referenceDate) &&
      isAfterTimestamp(i.paidAt || i.dueDate, lastClosingDate)
  );

  const installmentsTotal = Number(
    cyclePaidInstallments.reduce((acc, i) => acc + Math.max(0, Number(i.value) || 0), 0).toFixed(2)
  );

  const faturamentoTotal = Number((entriesTotal + installmentsTotal).toFixed(2));

  const rawCapRecovery = computeCapitalRecoveryForCashflows(
    cycleSales,
    cyclePaidInstallments,
    salesById,
    installmentsBySaleId
  );
  const capitalRecovery = Number(Math.min(faturamentoTotal, rawCapRecovery).toFixed(2));
  const netProfit = Number(Math.max(0, faturamentoTotal - capitalRecovery).toFixed(2));

  const profitMarginPct = faturamentoTotal > 0 ? (netProfit / faturamentoTotal) * 100 : 0;
  const capitalSharePct = faturamentoTotal > 0 ? (capitalRecovery / faturamentoTotal) * 100 : 0;

  const salesCount = cycleSales.length;
  const salesVolume = Number(
    cycleSales.reduce((acc, s) => acc + Math.max(0, Number(s.total) || 0), 0).toFixed(2)
  );
  const averageTicket = salesCount > 0 ? Number((salesVolume / salesCount).toFixed(2)) : 0;

  // Pendências do Ciclo: parcelas vencidas dentro do mês de referência em atraso antes do fechamento
  const overdueCutoff = options?.treatFullMonthAsEnded
    ? new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 1, 0, 0, 0, 0)
    : new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        0,
        0,
        0,
        0
      );

  const fullyPaidSaleIds = new Set<string>();
  sales.forEach((s) => {
    const sInsts = installmentsBySaleId.get(s.id) || [];
    const isFullyPaid =
      s.status === 'Liquidada' || (sInsts.length > 0 && sInsts.every((i) => i.status === 'Pago'));
    if (isFullyPaid) fullyPaidSaleIds.add(s.id);
  });

  const cycleOverdueInstallments = validInstallments.filter((inst) => {
    if (inst.saleId && fullyPaidSaleIds.has(inst.saleId)) return false;
    if (inst.status === 'Pago' || !inst.dueDate) return false;
    if (!isSameMonthAndYear(inst.dueDate, referenceDate)) return false;
    const due = parseDateToMidnight(inst.dueDate);
    return due.getTime() < overdueCutoff.getTime();
  });

  const pendingOverdueAmount = Number(
    cycleOverdueInstallments.reduce((acc, i) => acc + Math.max(0, Number(i.value) || 0), 0).toFixed(2)
  );
  const pendingOverdueCount = cycleOverdueInstallments.length;

  return {
    faturamentoTotal,
    entriesTotal,
    installmentsTotal,
    capitalRecovery,
    netProfit,
    profitMarginPct,
    capitalSharePct,
    salesCount,
    salesVolume,
    averageTicket,
    pendingOverdueAmount,
    pendingOverdueCount,
    cycleSales,
    cyclePaidInstallments,
    cycleOverdueInstallments,
  };
}

/**
 * Resolves full financial breakdown for any archived Closing record (supports both new enriched
 * closing snapshots and legacy closings such as 31/10/2026 without modifying database records).
 */
export function resolveClosingSummary(
  closing: Closing,
  allClosings: Closing[],
  sales: Sale[],
  installments: Installment[]
): ResolvedClosingSummary {
  const sortedAsc = [...allClosings].sort((a, b) => a.closedAt.localeCompare(b.closedAt));
  const idx = sortedAsc.findIndex((c) => c.id === closing.id);
  const prevClosing = idx > 0 ? sortedAsc[idx - 1] : null;
  const closingEndDate = new Date(closing.closedAt);
  const closingEndMs = closingEndDate.getTime();
  const prevEndMs = prevClosing ? new Date(prevClosing.closedAt).getTime() : null;

  const isInClosedWindow = (dateStr?: string) => {
    if (!dateStr || isNaN(closingEndMs)) return false;
    const ms = toTimestampMs(dateStr);
    if (isNaN(ms)) return false;
    if (ms > closingEndMs) return false;
    if (prevEndMs !== null && !isNaN(prevEndMs)) {
      if (ms <= prevEndMs) return false;
    }
    return isSameMonthAndYear(dateStr, closingEndDate);
  };

  const validSaleIds = new Set(sales.map((s) => s.id));
  const salesById = new Map(sales.map((s) => [s.id, s]));
  const validInstallments = installments.filter((i) => !i.saleId || validSaleIds.has(i.saleId));
  const installmentsBySaleId = buildSaleInstallmentMap(validInstallments);

  const cycleSales = sales.filter((s) => isInClosedWindow(s.createdAt || s.date));
  const cyclePaidInstallments = validInstallments.filter(
    (i) => i.status === 'Pago' && isInClosedWindow(i.paidAt || i.dueDate)
  );

  const hasStoredBreakdown = closing.revenue !== undefined && closing.revenue !== null;

  if (hasStoredBreakdown) {
    const faturamento = Number(closing.revenue) || 0;
    const capitalRecovery = Number(Math.min(faturamento, Number(closing.capitalRecovery) || 0).toFixed(2));
    const netProfit = Number(
      (closing.netProfit !== undefined ? Number(closing.netProfit) : Math.max(0, faturamento - capitalRecovery)).toFixed(2)
    );
    const salesCount = Number(closing.salesCount) || 0;
    const salesVolume = Number(closing.totalSales) || 0;
    const averageTicket =
      closing.averageTicket !== undefined
        ? Number(closing.averageTicket) || 0
        : salesCount > 0
          ? Number((salesVolume / salesCount).toFixed(2))
          : 0;
    const entriesTotal =
      closing.entriesTotal !== undefined
        ? Number(closing.entriesTotal) || 0
        : Number(cycleSales.reduce((acc, s) => acc + getSaleUpfrontCashflow(s), 0).toFixed(2));
    const installmentsTotal =
      closing.installmentsTotal !== undefined
        ? Number(closing.installmentsTotal) || 0
        : Number(cyclePaidInstallments.reduce((acc, i) => acc + Math.max(0, Number(i.value) || 0), 0).toFixed(2));

    return {
      closing,
      faturamento,
      capitalRecovery,
      netProfit,
      profitMarginPct: faturamento > 0 ? (netProfit / faturamento) * 100 : 0,
      capitalSharePct: faturamento > 0 ? (capitalRecovery / faturamento) * 100 : 0,
      salesCount,
      salesVolume,
      averageTicket,
      entriesTotal,
      installmentsTotal,
      pendingOverdueAmount: Number(closing.pendingOverdueAmount) || 0,
      pendingOverdueCount: Number(closing.pendingOverdueCount) || 0,
      isLegacySnapshot: false,
      cycleSales,
      cyclePaidInstallments,
    };
  }

  // Legacy closing fallback (older records stored realized faturamento in `profit` field)
  const faturamento = Number(closing.profit) || 0;
  const reconstructedCapRec = computeCapitalRecoveryForCashflows(
    cycleSales,
    cyclePaidInstallments,
    salesById,
    installmentsBySaleId
  );
  const capitalRecovery = Number(Math.min(faturamento, reconstructedCapRec).toFixed(2));
  const netProfit = Number(Math.max(0, faturamento - capitalRecovery).toFixed(2));
  const salesCount = Number(closing.salesCount) || cycleSales.length || 0;
  const salesVolume = Number(closing.totalSales) || 0;
  const averageTicket = salesCount > 0 ? Number((salesVolume / salesCount).toFixed(2)) : 0;

  const entriesTotal = Number(
    cycleSales.reduce((acc, s) => acc + getSaleUpfrontCashflow(s), 0).toFixed(2)
  );
  const installmentsTotal = Number(
    cyclePaidInstallments.reduce((acc, i) => acc + Math.max(0, Number(i.value) || 0), 0).toFixed(2)
  );

  return {
    closing,
    faturamento,
    capitalRecovery,
    netProfit,
    profitMarginPct: faturamento > 0 ? (netProfit / faturamento) * 100 : 0,
    capitalSharePct: faturamento > 0 ? (capitalRecovery / faturamento) * 100 : 0,
    salesCount,
    salesVolume,
    averageTicket,
    entriesTotal,
    installmentsTotal,
    pendingOverdueAmount: 0,
    pendingOverdueCount: 0,
    isLegacySnapshot: true,
    cycleSales,
    cyclePaidInstallments,
  };
}

export interface OpenInstallmentsPortfolioSummary {
  totalOpenReceivables: number;
  totalOpenCapital: number;
  totalOpenProfit: number;
  openProfitMarginPct: number;
  openCapitalSharePct: number;
  openInstallmentsCount: number;
  activeContractsCount: number;
  monthlyInstallmentsEstimate: number;
}

/**
 * Computes the complete financial breakdown of all open/pending installments across active contracts:
 * - totalOpenReceivables: total gross balance of pending installments
 * - totalOpenCapital: remaining unrecovered cost embedded in standard open installments
 * - totalOpenProfit: net profit embedded in all open installments (including 100% of interest-only pending installments)
 */
export function computeOpenInstallmentsPortfolioSummary(
  sales: Sale[],
  installments: Installment[]
): OpenInstallmentsPortfolioSummary {
  const validSaleIds = new Set(sales.map((s) => s.id));
  const salesById = new Map(sales.map((s) => [s.id, s]));
  const installmentsBySaleId = buildSaleInstallmentMap(
    installments.filter((i) => !i.saleId || validSaleIds.has(i.saleId))
  );

  const fullyPaidSaleIds = new Set<string>();
  sales.forEach((s) => {
    const sInsts = installmentsBySaleId.get(s.id) || [];
    const isFullyPaid =
      s.status === 'Liquidada' || (sInsts.length > 0 && sInsts.every((i) => i.status === 'Pago'));
    if (isFullyPaid) fullyPaidSaleIds.add(s.id);
  });

  const activeContracts = sales.filter((s) => !fullyPaidSaleIds.has(s.id));
  const monthlyInstallmentsEstimate = Number(
    activeContracts.reduce((acc, s) => acc + (Number(s.installmentValue) || 0), 0).toFixed(2)
  );

  const pendingOpenInstallments = installments.filter((inst) => {
    if (inst.status !== 'Pendente') return false;
    if (inst.saleId && !validSaleIds.has(inst.saleId)) return false;
    if (inst.saleId && fullyPaidSaleIds.has(inst.saleId)) return false;
    return true;
  });

  const pendingBySaleId = new Map<string, number>();
  pendingOpenInstallments.forEach((inst) => {
    const key = inst.saleId || '__unlinked__';
    pendingBySaleId.set(key, (pendingBySaleId.get(key) || 0) + Math.max(0, Number(inst.value) || 0));
  });

  let totalOpenReceivables = 0;
  let totalOpenCapital = 0;

  pendingBySaleId.forEach((pendingSum, saleId) => {
    totalOpenReceivables += pendingSum;
    if (saleId === '__unlinked__') return;

    const sale = salesById.get(saleId);
    if (!sale) return;

    if (sale.isInterestOnly) {
      // Pending monthly interest installments represent pure interest yield (principal is separate)
      return;
    }

    const allSaleInsts = installmentsBySaleId.get(sale.id) || [];
    const inv = calculateSaleInvestment(sale, allSaleInsts);
    totalOpenCapital += Math.min(pendingSum, inv.remainingInvested);
  });

  totalOpenReceivables = Number(totalOpenReceivables.toFixed(2));
  totalOpenCapital = Number(Math.min(totalOpenReceivables, totalOpenCapital).toFixed(2));
  const totalOpenProfit = Number(Math.max(0, totalOpenReceivables - totalOpenCapital).toFixed(2));
  const openProfitMarginPct =
    totalOpenReceivables > 0 ? (totalOpenProfit / totalOpenReceivables) * 100 : 0;
  const openCapitalSharePct =
    totalOpenReceivables > 0 ? (totalOpenCapital / totalOpenReceivables) * 100 : 0;

  return {
    totalOpenReceivables,
    totalOpenCapital,
    totalOpenProfit,
    openProfitMarginPct,
    openCapitalSharePct,
    openInstallmentsCount: pendingOpenInstallments.length,
    activeContractsCount: activeContracts.length,
    monthlyInstallmentsEstimate,
  };
}
