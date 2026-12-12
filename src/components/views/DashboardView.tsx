import {
  ShoppingBag,
  FileText,
  Pencil,
  Trash2,
  Package,
  ArrowUpRight,
} from 'lucide-react';
import { DashboardStats } from '../CommonUI';
import { Closing, Installment, Product, Sale, Settings } from '../../types';
import { formatLocalDateBR } from '../../lib/dateUtils';

interface DashboardViewProps {
  settings: Settings;
  products: Product[];
  sales: Sale[];
  installments: Installment[];
  closings: Closing[];
  isInitialLoading: boolean;
  hideDashboardValues: boolean;
  money: (val: number) => string;
  onNavigate: (view: string, filter?: string) => void;
  onViewContract: (sale: Sale) => void;
  onEditSale: (sale: Sale) => void;
  onDeleteSale: (sale: Sale) => void;
  onSelectStockProduct: (productName: string) => void;
}

export function DashboardView({
  settings,
  products,
  sales,
  installments,
  closings,
  isInitialLoading,
  hideDashboardValues,
  money,
  onNavigate,
  onViewContract,
  onEditSale,
  onDeleteSale,
  onSelectStockProduct,
}: DashboardViewProps) {
  const rawFirstName = settings.userName ? settings.userName.trim().split(' ')[0] : '';
  const firstName = rawFirstName
    ? rawFirstName.toLowerCase() === 'doglas'
      ? 'Douglas'
      : rawFirstName.charAt(0).toUpperCase() + rawFirstName.slice(1).toLowerCase()
    : 'Operador';

  const recentSales = sales.slice(-6).reverse();
  const featuredProducts = products
    .filter(
      (p) =>
        (p.quantity !== undefined ? p.quantity > 0 : p.status === 'Disponivel') && p.status !== 'Vendido'
    )
    .slice(0, 4);

  return (
    <div className="flex flex-col gap-5 sm:gap-6 animate-view-enter">
      {/* Header Executivo Compacto */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-white tracking-tight leading-snug">
            Olá, <span className="text-zinc-200">{firstName}</span>
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Resumo operacional da carteira
          </p>
        </div>
      </div>

      {/* Resumo Financeiro Compacto + 4 Indicadores */}
      <DashboardStats
        products={products}
        sales={sales}
        installments={installments}
        closings={closings}
        hideValues={hideDashboardValues}
        onNavigate={onNavigate}
      />

      {/* Split Principal (Extrato de Operações + Estoque Disponível) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Operações Recentes — Estilo Extrato Bancário */}
        <div className="lg:col-span-7 bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                Operações Recentes
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Últimos lançamentos registrados
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Ver todas</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          <div className="flex-1 flex flex-col">
            {isInitialLoading && sales.length === 0 ? (
              <div className="p-10 flex flex-col items-center justify-center gap-3 text-center my-auto">
                <div className="w-5 h-5 border-2 border-white/25 border-t-white rounded-full animate-spin" />
                <span className="text-xs text-zinc-400">Sincronizando operações...</span>
              </div>
            ) : recentSales.length === 0 ? (
              <div className="p-10 flex flex-col items-center justify-center gap-2.5 text-center my-auto">
                <ShoppingBag size={24} className="text-zinc-600" />
                <div>
                  <p className="text-sm font-medium text-zinc-300">Nenhuma operação registrada</p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Registre sua primeira venda na aba Vendas.
                  </p>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {recentSales.map((sale) => {
                  const isReceiptSale = sale.saleType === 'pix' || sale.saleType === 'credit_card';
                  const signed = Boolean(sale.isSigned || sale.signature?.signed || sale.signatureImage || sale.signature?.signatureImage);
                  const modalityLabel =
                    sale.saleType === 'pix'
                      ? 'Pix'
                      : sale.saleType === 'credit_card'
                        ? 'Crédito'
                        : 'Crediário';

                  const paymentPlanText =
                    sale.saleType === 'pix'
                      ? 'À vista'
                      : sale.saleType === 'credit_card'
                        ? `${sale.cardInstallments || sale.installmentsCount || 1}x ${
                            hideDashboardValues
                              ? 'R$ •••'
                              : money(sale.cardInstallmentValue || sale.installmentValue || sale.total)
                          }`
                        : `${sale.installmentsCount || 1}x ${
                            hideDashboardValues ? 'R$ •••' : money(sale.installmentValue)
                          }`;

                  const statusLabel = isReceiptSale
                    ? sale.status === 'Liquidada' || sale.saleType === 'pix'
                      ? 'Quitado'
                      : 'Confirmado'
                    : signed
                      ? 'Assinado'
                      : 'Pendente';

                  const statusDotClass = isReceiptSale
                    ? 'bg-emerald-400'
                    : signed
                      ? 'bg-emerald-400'
                      : 'bg-amber-400';

                  return (
                    <div
                      key={sale.id}
                      className="px-4 py-3 sm:px-5 sm:py-3.5 hover:bg-white/[0.02] transition-colors flex flex-col gap-1.5"
                    >
                      {/* Linha Superior: Modelo + Tag | Valor Total */}
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onViewContract(sale)}
                          className="flex items-center gap-2 min-w-0 text-left cursor-pointer group flex-1"
                          title={isReceiptSale ? 'Visualizar recibo' : 'Visualizar contrato'}
                        >
                          <span className="text-[13px] sm:text-sm font-medium text-zinc-100 group-hover:text-white transition-colors truncate">
                            {sale.productName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] font-medium text-zinc-300 shrink-0 whitespace-nowrap">
                            {modalityLabel}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onViewContract(sale)}
                          className="text-[13px] sm:text-sm font-semibold text-white tabular-nums shrink-0 cursor-pointer hover:text-zinc-200 transition-colors"
                        >
                          {hideDashboardValues ? 'R$ ••••••' : money(sale.total)}
                        </button>
                      </div>

                      {/* Linha Inferior: Cliente · Data · Status | Parcelamento + Ações */}
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onViewContract(sale)}
                          className="flex items-center gap-1.5 text-[11px] text-zinc-500 min-w-0 text-left cursor-pointer"
                        >
                          <span className="text-zinc-400 truncate">{sale.client}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums shrink-0">
                            {formatLocalDateBR(sale.date || sale.createdAt)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 shrink-0 text-zinc-400">
                            <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} aria-hidden="true" />
                            <span>{statusLabel}</span>
                          </span>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-zinc-500 tabular-nums whitespace-nowrap hidden xs:inline sm:inline">
                            {paymentPlanText}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onViewContract(sale)}
                              className="h-7 w-7 rounded-lg border border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-white hover:border-white/[0.2] transition-colors grid place-items-center cursor-pointer"
                              title={isReceiptSale ? 'Visualizar Recibo' : 'Visualizar Contrato'}
                              aria-label={isReceiptSale ? 'Visualizar Recibo' : 'Visualizar Contrato'}
                            >
                              <FileText size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditSale(sale)}
                              className="h-7 w-7 rounded-lg border border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-white hover:border-white/[0.2] transition-colors grid place-items-center cursor-pointer"
                              title={isReceiptSale ? 'Editar Venda' : 'Editar Contrato'}
                              aria-label={isReceiptSale ? 'Editar Venda' : 'Editar Contrato'}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSale(sale)}
                              className="h-7 w-7 rounded-lg border border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-red-400 hover:border-red-500/35 transition-colors grid place-items-center cursor-pointer"
                              title={isReceiptSale ? 'Excluir Venda' : 'Excluir Contrato'}
                              aria-label={isReceiptSale ? 'Excluir Venda' : 'Excluir Contrato'}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Estoque Disponível */}
        <div className="lg:col-span-5 bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                Estoque em Destaque
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Ativos disponíveis para venda
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Ver estoque</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          <div className="p-4 sm:p-5 flex-1 flex flex-col">
            {featuredProducts.length === 0 ? (
              <div className="p-8 bg-white/[0.015] border border-dashed border-white/[0.08] rounded-xl flex flex-col items-center justify-center gap-2.5 text-center flex-1">
                <Package size={24} className="text-zinc-600" />
                <div>
                  <p className="text-sm font-medium text-zinc-300">Estoque sem itens disponíveis</p>
                  <p className="text-xs text-zinc-500 mt-0.5">Cadastre novos ativos na aba Estoque.</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 flex-1 content-start">
                {featuredProducts.map((product) => {
                  const qty = product.quantity !== undefined ? product.quantity : 1;
                  return (
                    <button
                      type="button"
                      key={product.id}
                      onClick={() => onSelectStockProduct(product.name)}
                      className="p-2.5 bg-[#09090B]/70 border border-white/[0.08] rounded-xl flex flex-col gap-2 group hover:border-white/[0.2] hover:bg-[#16161A] transition-colors cursor-pointer text-left min-w-0"
                    >
                      <div className="w-full aspect-[4/3] rounded-lg bg-[#09090B] border border-white/[0.06] overflow-hidden relative">
                        {product.photo ? (
                          <img
                            src={product.photo}
                            alt={product.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/20">
                            <Package size={22} />
                          </div>
                        )}
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 border border-white/[0.1] text-[10px] font-medium text-zinc-200 tabular-nums">
                          {qty} un.
                        </span>
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-medium text-zinc-200 truncate">{product.name}</h4>
                        <p className="text-[13px] font-semibold text-white tabular-nums truncate mt-0.5">
                          {hideDashboardValues ? 'R$ ••••••' : money(product.sale)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
