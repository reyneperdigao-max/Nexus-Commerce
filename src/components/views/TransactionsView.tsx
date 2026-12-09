import { BadgeDollarSign, Search, AlertCircle, MessageCircle, FileText } from 'lucide-react';
import { formatLocalDateBR } from '../../lib/dateUtils';

interface TransactionsViewProps {
  transactions: any[];
  filteredTransactions: any[];
  txSearch: string;
  setTxSearch: (val: string) => void;
  txTypeFilter: 'all' | 'entrada' | 'parcela';
  setTxTypeFilter: (val: 'all' | 'entrada' | 'parcela') => void;
  txMethodFilter: string;
  setTxMethodFilter: (val: string) => void;
  money: (val: number) => string;
  getWhatsAppShareLink: (tx: any) => string;
  onViewReceipt: (tx: any) => void;
}

export function TransactionsView({
  transactions,
  filteredTransactions,
  txSearch,
  setTxSearch,
  txTypeFilter,
  setTxTypeFilter,
  txMethodFilter,
  setTxMethodFilter,
  money,
  getWhatsAppShareLink,
  onViewReceipt,
}: TransactionsViewProps) {
  const totalEntradas = transactions
    .filter((t) => t.type === 'entrada')
    .reduce((acc, t) => acc + (Number(t.value) || 0), 0);
  const totalParcelas = transactions
    .filter((t) => t.type === 'parcela')
    .reduce((acc, t) => acc + (Number(t.value) || 0), 0);
  const totalConciliado = transactions.reduce((acc, t) => acc + (Number(t.value) || 0), 0);

  return (
    <div className="flex flex-col gap-5 animate-view-enter">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
          Transações & Recebimentos
        </h1>
        <p className="text-xs sm:text-[13px] text-zinc-400 mt-0.5">
          Fluxo conciliado de entradas, parcelas quitadas e comprovantes
        </p>
      </div>

      {/* Hero Compacto Executivo */}
      <div className="bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 block">
              Total Transacionado
            </span>
            <strong className="text-2xl sm:text-3xl font-bold text-white tracking-tight block mt-1 tabular-figure">
              {money(totalConciliado)}
            </strong>
            <span className="text-[11px] text-zinc-500 block mt-0.5">
              Fluxo total conciliado no caixa
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.08] text-zinc-200 flex items-center justify-center shrink-0">
            <BadgeDollarSign size={18} />
          </div>
        </div>

        <div className="grid grid-cols-2 divide-x divide-white/[0.08] border-t border-white/[0.08] bg-[#09090B]/40">
          <div className="px-4 py-3 sm:px-5 sm:py-3.5">
            <span className="text-[11px] font-medium text-zinc-400 block">Entradas</span>
            <strong className="text-base sm:text-lg font-semibold text-white tabular-figure block mt-0.5">
              {money(totalEntradas)}
            </strong>
          </div>
          <div className="px-4 py-3 sm:px-5 sm:py-3.5">
            <span className="text-[11px] font-medium text-zinc-400 block">Parcelas</span>
            <strong className="text-base sm:text-lg font-semibold text-white tabular-figure block mt-0.5">
              {money(totalParcelas)}
            </strong>
          </div>
        </div>
      </div>

      {/* Painel de Filtros & Histórico */}
      <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-white tracking-tight">
              Histórico de Fluxo
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5 tabular-figure">
              Exibindo {filteredTransactions.length} de {transactions.length} lançamentos
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="grid grid-cols-3 sm:flex bg-[#09090B] p-1 rounded-xl border border-white/[0.08]">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'entrada', label: 'Entradas' },
                  { id: 'parcela', label: 'Parcelas' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTxTypeFilter(t.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    txTypeFilter === t.id
                      ? 'bg-white text-[#09090B]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <select
              value={txMethodFilter}
              onChange={(e) => setTxMethodFilter(e.target.value)}
              className="h-10 bg-[#09090B] border border-white/[0.08] rounded-xl px-3 text-xs text-zinc-200 outline-none focus:border-white/30 cursor-pointer [color-scheme:dark]"
            >
              <option value="all">Meio de Pagamento (Todos)</option>
              <option value="Pix">Pix</option>
              <option value="Cartão de Crédito">Cartão de Crédito</option>
              <option value="Cartão de Débito">Cartão de Débito</option>
              <option value="Dinheiro">Dinheiro</option>
              <option value="Transferência">Transferência</option>
              <option value="Outro">Outro</option>
            </select>
          </div>
        </div>

        {/* Busca */}
        <div className="relative">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
            size={15}
          />
          <input
            type="search"
            value={txSearch}
            onChange={(e) => setTxSearch(e.target.value)}
            placeholder="Buscar cliente ou produto..."
            className="h-10 w-full bg-[#09090B] border border-white/[0.08] focus:border-white/25 rounded-xl pl-10 pr-4 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none transition-colors"
          />
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-10 text-center gap-3 bg-[#09090B]/60 rounded-xl border border-dashed border-white/[0.08]">
            <AlertCircle size={28} className="text-zinc-600" />
            <div>
              <p className="text-white font-semibold text-sm">Nenhuma transação encontrada</p>
              <p className="text-xs text-zinc-500 mt-1">Altere os filtros para visualizar outros resultados</p>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="flex flex-col gap-2.5 lg:hidden">
              {filteredTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="p-3.5 rounded-xl bg-[#09090B]/70 border border-white/[0.08] flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <strong className="text-sm font-semibold text-white block truncate">
                        {tx.client}
                      </strong>
                      <span className="text-xs text-zinc-400 block truncate mt-0.5">
                        {tx.productName}
                      </span>
                    </div>
                    <strong className="text-sm font-bold text-white tabular-figure shrink-0">
                      +{money(tx.value)}
                    </strong>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/[0.04] text-zinc-300 border border-white/[0.08]">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          tx.type === 'entrada' ? 'bg-zinc-300' : 'bg-emerald-400/80'
                        }`}
                      />
                      {tx.label}
                    </span>
                    <span className="tabular-figure text-[11px] text-zinc-400">
                      {tx.paymentMethod} · {formatLocalDateBR(tx.date, { showTime: true })}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
                    <a
                      href={getWhatsAppShareLink(tx)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <MessageCircle size={13} className="text-zinc-400" />
                      <span>WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onViewReceipt(tx)}
                      className="h-9 rounded-lg bg-white/[0.08] hover:bg-white hover:text-[#09090B] border border-white/[0.12] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <FileText size={13} />
                      <span>Recibo PDF</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto custom-scrollbar">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] font-medium uppercase tracking-wider text-zinc-500 h-11">
                    <th className="px-4 py-3">Cliente / ID</th>
                    <th className="px-4 py-3">Operação</th>
                    <th className="px-4 py-3">Produto</th>
                    <th className="px-4 py-3">Pagamento</th>
                    <th className="px-4 py-3">Data & Hora</th>
                    <th className="px-4 py-3 text-right">Valor</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-white/[0.02] transition-colors h-16">
                      <td className="px-4 py-3">
                        <strong className="text-white font-semibold text-sm block">{tx.client}</strong>
                        <span className="text-[11px] text-zinc-500 font-mono tabular-figure">
                          #{tx.id.substring(0, 8).toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white/[0.04] border border-white/[0.08] text-zinc-300">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              tx.type === 'entrada' ? 'bg-zinc-300' : 'bg-emerald-400/80'
                            }`}
                          />
                          {tx.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-300 font-medium">{tx.productName}</td>
                      <td className="px-4 py-3 text-xs text-zinc-400">{tx.paymentMethod}</td>
                      <td className="px-4 py-3 text-xs text-zinc-400 tabular-figure">
                        {formatLocalDateBR(tx.date, { showTime: true })}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <strong className="text-white text-sm font-bold tabular-figure">
                          +{money(tx.value)}
                        </strong>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <a
                            href={getWhatsAppShareLink(tx)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
                          >
                            <MessageCircle size={13} className="text-zinc-400" />
                            <span>WhatsApp</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => onViewReceipt(tx)}
                            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white hover:text-[#09090B] border border-white/[0.12] text-white text-xs font-semibold transition-colors cursor-pointer"
                            title="Visualizar e Baixar Recibo PDF"
                          >
                            <FileText size={13} />
                            <span>Recibo</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
