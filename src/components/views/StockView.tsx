import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  SlidersHorizontal,
  DollarSign,
  Zap,
  Plus,
  Boxes,
  TrendingUp,
  BadgeDollarSign,
  Package,
  Camera,
  Minus,
  ShoppingBag,
  Pencil,
  Trash2,
  Upload,
  FileSpreadsheet,
  Check,
  X,
  AlertTriangle,
  Smartphone,
} from 'lucide-react';
import { Product, Sale } from '../../types';
import { annotateMvLockDuplicates, parseMvLockInput } from '../../lib/mvLockParser';
import { getIphoneThumbnail } from '../../lib/iphoneThumbnails';

interface StockFinancials {
  totalInvested: number;
  totalProjectedSale: number;
  totalProjectedProfit: number;
  totalUnits: number;
  availableModels: number;
  marginPct: string;
}

interface StockViewProps {
  products: Product[];
  sales: Sale[];
  filteredProducts: Product[];
  searchTerm: string;
  setSearchTerm: (val: string) => void;
  stockFinancials: StockFinancials;
  money: (val: number) => string;
  onImportProductsBatch: (items: Array<Omit<Product, 'id' | 'createdAt'>>) => Promise<Product[]>;
  onOpenCapitalManager: () => void;
  onQuickPayment: () => void;
  onQuickAdvance: () => void;
  onNewProduct: () => void;
  onEditProduct: (product: Product) => void;
  onUpdateProduct: (id: string, updates: Partial<Product>) => void;
  onSellProduct: (product: Product) => void;
  onDeleteProduct: (product: Product) => void;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

interface ImportRowDraft {
  selected?: boolean;
  cost: string;
  sale: string;
}

export function StockView({
  products,
  sales,
  filteredProducts,
  searchTerm,
  setSearchTerm,
  stockFinancials,
  money,
  onImportProductsBatch,
  onOpenCapitalManager,
  onQuickPayment,
  onQuickAdvance,
  onNewProduct,
  onEditProduct,
  onUpdateProduct,
  onSellProduct,
  onDeleteProduct,
  onShowToast,
}: StockViewProps) {
  const [showMvLockModal, setShowMvLockModal] = useState(false);
  const [mvLockRawText, setMvLockRawText] = useState('');
  const [mvLockFileName, setMvLockFileName] = useState('');
  const [draftEdits, setDraftEdits] = useState<Record<string, ImportRowDraft>>({});
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Only available products are displayed on the main Stock screen
  const availableStockProducts = useMemo(
    () =>
      filteredProducts.filter(
        (p) => (p.quantity !== undefined ? p.quantity > 0 : p.status === 'Disponivel') && p.status !== 'Vendido'
      ),
    [filteredProducts]
  );

  // Parsed MV Lock rows annotated with duplicate IMEI check against ALL Firestore products (available + sold) & sales
  const parsedDevices = useMemo(() => {
    const rawParsed = parseMvLockInput(mvLockRawText);
    return annotateMvLockDuplicates(rawParsed, products, sales);
  }, [mvLockRawText, products, sales]);

  const getDraftKey = (imei: string, rawLine: string, idx: number) =>
    imei ? `imei:${imei}` : `line:${idx}:${rawLine.slice(0, 48)}`;

  const resolvedDevices = useMemo(() => {
    return parsedDevices.map((item, idx) => {
      const key = getDraftKey(item.imei, item.rawLine, idx);
      const draft = draftEdits[key];
      const isSelected = item.isDuplicate ? false : draft?.selected !== undefined ? draft.selected : true;
      return {
        ...item,
        draftKey: key,
        isSelected,
        costInput: draft?.cost ?? '',
        saleInput: draft?.sale ?? '',
        thumbnail: getIphoneThumbnail(item.model, item.color),
      };
    });
  }, [parsedDevices, draftEdits]);

  const selectedDevicesToImport = useMemo(
    () => resolvedDevices.filter((d) => d.isSelected && !d.isDuplicate),
    [resolvedDevices]
  );

  const duplicateCount = useMemo(
    () => resolvedDevices.filter((d) => d.isDuplicate).length,
    [resolvedDevices]
  );

  const updateRowDraft = (key: string, patch: Partial<ImportRowDraft>) => {
    setDraftEdits((prev) => ({
      ...prev,
      [key]: {
        cost: prev[key]?.cost ?? '',
        sale: prev[key]?.sale ?? '',
        selected: prev[key]?.selected,
        ...patch,
      },
    }));
  };

  const handleToggleAllSelectable = (selectAll: boolean) => {
    setDraftEdits((prev) => {
      const next = { ...prev };
      resolvedDevices.forEach((d) => {
        if (!d.isDuplicate) {
          next[d.draftKey] = {
            cost: next[d.draftKey]?.cost ?? '',
            sale: next[d.draftKey]?.sale ?? '',
            selected: selectAll,
          };
        }
      });
      return next;
    });
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMvLockFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = typeof ev.target?.result === 'string' ? ev.target.result : '';
      setMvLockRawText(content);
      setDraftEdits({});
      if (!content.trim()) {
        onShowToast('O arquivo selecionado está vazio.', 'error');
      }
    };
    reader.onerror = () => {
      onShowToast('Não foi possível ler o arquivo selecionado.', 'error');
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  };

  const handleCloseMvLockModal = () => {
    if (isImporting) return;
    setShowMvLockModal(false);
  };

  const handleConfirmImport = async () => {
    if (selectedDevicesToImport.length === 0 || isImporting) return;
    setIsImporting(true);
    try {
      const payload: Array<Omit<Product, 'id' | 'createdAt'>> = selectedDevicesToImport.map((item) => {
        const parsedCost = parseFloat((item.costInput || '').replace(',', '.'));
        const parsedSale = parseFloat((item.saleInput || '').replace(',', '.'));
        return {
          name: item.displayName,
          category: 'Celular',
          imei: (item.imei || item.serialNumber || '').trim() || undefined,
          photo: item.thumbnail,
          cost: Number.isFinite(parsedCost) && parsedCost > 0 ? Number(parsedCost.toFixed(2)) : 0,
          sale: Number.isFinite(parsedSale) && parsedSale > 0 ? Number(parsedSale.toFixed(2)) : 0,
          quantity: 1,
          status: 'Disponivel',
        };
      });

      const created = await onImportProductsBatch(payload);
      if (created.length > 0) {
        onShowToast(`${created.length} aparelho(s) importado(s) da MV Lock com sucesso!`);
        setMvLockRawText('');
        setMvLockFileName('');
        setDraftEdits({});
        setShowMvLockModal(false);
      } else {
        onShowToast('Não foi possível concluir a importação dos aparelhos.', 'error');
      }
    } catch (err: any) {
      onShowToast('Erro ao importar aparelhos: ' + (err?.message || 'Tente novamente'), 'error');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 animate-view-enter">
      {/* Header & Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">Estoque de Produtos</h1>
          <p className="text-xs sm:text-[13px] text-zinc-400 mt-0.5">
            Ativos disponíveis em carteira, capital alocado e importação MV Lock
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 min-w-[200px] sm:w-60">
            <Search
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
              size={16}
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar no estoque..."
              className="fintech-input w-full pl-10 pr-4"
            />
          </div>

          <button
            type="button"
            onClick={onOpenCapitalManager}
            className="h-11 px-3.5 bg-white/[0.06] hover:bg-white/[0.12] border border-[#23272F] text-[#E5E7EB] rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
            title="Ajustar valores investidos em lote"
          >
            <SlidersHorizontal size={15} />
            <span>Atualizar Capital</span>
          </button>

          <button
            type="button"
            onClick={onQuickPayment}
            className="h-11 px-3.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Quitar parcela pendente"
          >
            <DollarSign size={15} />
            <span className="hidden sm:inline">Quitar</span>
          </button>

          <button
            type="button"
            onClick={onQuickAdvance}
            className="h-11 px-3.5 bg-[#0E1014] hover:bg-[#121418] border border-[#23272F] text-zinc-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Antecipar parcelas"
          >
            <Zap size={15} className="text-[#E5E7EB]" />
            <span className="hidden sm:inline">Antecipar</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMvLockModal(true)}
            className="h-11 px-3.5 bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.2] text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet size={15} className="text-[#E5E7EB]" />
            <span>Importar da MV Lock</span>
          </button>

          <button
            type="button"
            onClick={onNewProduct}
            className="h-11 px-4 sm:px-5 bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] rounded-xl font-bold text-xs flex items-center gap-2 hover:brightness-95 active:scale-95 transition-all shrink-0 cursor-pointer shadow-[0_4px_16px_rgba(255,255,255,0.14)] whitespace-nowrap"
          >
            <Plus size={16} strokeWidth={2.5} />
            <span>Novo Produto</span>
          </button>
        </div>
      </div>

      {/* KPIs Financeiros de Estoque (Padrão Executivo Nexus Private) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-5 border-[#23272F] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl bg-white/[0.08] border border-white/[0.14] flex items-center justify-center text-[#E5E7EB]">
              <Boxes size={18} />
            </div>
            <button
              type="button"
              onClick={onOpenCapitalManager}
              className="h-7 px-2.5 bg-white/[0.06] hover:bg-white/[0.12] border border-[#23272F] text-[#D1D5DB] rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal size={11} />
              <span>Custos</span>
            </button>
          </div>
          <div>
            <span className="text-xs font-medium text-zinc-400 block">Capital em Estoque</span>
            <strong className="text-2xl font-bold text-white tracking-tight tabular-figure block mt-0.5">
              {money(stockFinancials.totalInvested)}
            </strong>
            <p className="text-[11px] text-zinc-500 mt-1">Custo total das unidades disponíveis</p>
          </div>
        </div>

        <div className="glass-card p-5 border-sky-500/25 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center text-sky-400">
              <TrendingUp size={18} />
            </div>
            <span className="text-[11px] font-medium text-sky-300">Valor de Venda</span>
          </div>
          <div>
            <span className="text-xs font-medium text-zinc-400 block">Faturamento Projetado</span>
            <strong className="text-2xl font-bold text-sky-400 tracking-tight tabular-figure block mt-0.5">
              {money(stockFinancials.totalProjectedSale)}
            </strong>
            <p className="text-[11px] text-zinc-500 mt-1">Potencial bruto de venda do estoque</p>
          </div>
        </div>

        <div className="glass-card p-5 border-emerald-500/25 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-400">
              <BadgeDollarSign size={18} />
            </div>
            <span className="text-[11px] font-semibold text-emerald-400 tabular-figure">
              {stockFinancials.marginPct}% margem
            </span>
          </div>
          <div>
            <span className="text-xs font-medium text-zinc-400 block">Lucro Bruto Estimado</span>
            <strong className="text-2xl font-bold text-emerald-400 tracking-tight tabular-figure block mt-0.5">
              {money(stockFinancials.totalProjectedProfit)}
            </strong>
            <p className="text-[11px] text-zinc-500 mt-1">Receita prevista menos custo de entrada</p>
          </div>
        </div>

        <div className="glass-card p-5 border-[#23272F] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-[#E5E7EB]">
              <Package size={18} />
            </div>
            <span className="text-[11px] font-medium text-zinc-400 tabular-figure">
              {stockFinancials.availableModels} modelos
            </span>
          </div>
          <div>
            <span className="text-xs font-medium text-zinc-400 block">Volume Físico</span>
            <strong className="text-2xl font-bold text-white tracking-tight tabular-figure block mt-0.5">
              {stockFinancials.totalUnits} <span className="text-sm font-medium text-zinc-400">unidades</span>
            </strong>
            <p className="text-[11px] text-zinc-500 mt-1">Ativos disponíveis para venda</p>
          </div>
        </div>
      </div>

      {/* Lista Mobile (Cards Responsivos - Apenas Disponíveis) */}
      <div className="flex flex-col gap-3 lg:hidden">
        {availableStockProducts.length === 0 ? (
          <div className="glass-card p-10 text-center flex flex-col items-center gap-3 border-[#23272F]">
            <Package size={36} className="text-zinc-600" />
            <h4 className="text-sm font-semibold text-white">Nenhum ativo disponível no estoque</h4>
            <p className="text-xs text-zinc-500 max-w-sm">
              Adicione um aparelho manualmente ou importe sua lista diretamente da MV Lock.
            </p>
          </div>
        ) : (
          availableStockProducts.map((p) => {
            const qty = p.quantity !== undefined ? p.quantity : 1;

            const handleIncrement = () => {
              const newQty = qty + 1;
              onUpdateProduct(p.id, { quantity: newQty, status: 'Disponivel' });
              onShowToast(`Estoque de "${p.name}" atualizado para ${newQty}.`);
            };

            const handleDecrement = () => {
              if (qty <= 0) return;
              const newQty = qty - 1;
              onUpdateProduct(p.id, { quantity: newQty, status: newQty > 0 ? 'Disponivel' : 'Vendido' });
              onShowToast(
                newQty > 0
                  ? `Estoque de "${p.name}" atualizado para ${newQty}.`
                  : `"${p.name}" marcado como vendido e removido da lista disponível.`
              );
            };

            return (
              <div key={p.id} className="glass-card p-4 border-[#23272F] flex flex-col gap-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl border border-[#23272F] bg-[#000000] overflow-hidden flex items-center justify-center shrink-0">
                      {p.photo ? (
                        <img src={p.photo} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <Package size={20} className="text-zinc-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-white truncate">{p.name}</h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="text-xs text-zinc-400">{p.category}</span>
                        {p.imei ? (
                          <span className="text-[11px] font-mono text-zinc-300 bg-white/[0.04] border border-white/[0.08] px-1.5 py-0.5 rounded-md truncate max-w-[190px] tabular-figure">
                            IMEI: {p.imei}
                          </span>
                        ) : p.category === 'Celular' ? (
                          <button
                            type="button"
                            onClick={() => onEditProduct(p)}
                            className="text-[11px] text-[#D1D5DB] hover:text-white underline decoration-white/30 underline-offset-2 cursor-pointer"
                          >
                            + Informar IMEI
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>Disponível</span>
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-xs">
                  <div>
                    <span className="text-[11px] text-zinc-500 block">Custo Un.</span>
                    <strong className="text-zinc-200 font-semibold tabular-figure block mt-0.5">
                      {money(Number(p.cost) || 0)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-zinc-500 block">Investido</span>
                    <strong className="text-[#D1D5DB] font-semibold tabular-figure block mt-0.5">
                      {money((Number(p.cost) || 0) * qty)}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-zinc-500 block">Venda</span>
                    <strong className="text-white font-bold tabular-figure block mt-0.5">{money(p.sale)}</strong>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleDecrement}
                      disabled={qty <= 0}
                      className="w-9 h-9 rounded-lg bg-white/[0.04] border border-white/[0.1] text-zinc-300 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      aria-label="Diminuir estoque"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-9 text-center text-sm font-bold text-white tabular-figure">{qty}</span>
                    <button
                      type="button"
                      onClick={handleIncrement}
                      className="w-9 h-9 rounded-lg bg-white/[0.04] border border-white/[0.1] text-zinc-300 flex items-center justify-center cursor-pointer"
                      aria-label="Aumentar estoque"
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSellProduct(p)}
                      className="h-9 px-3 rounded-lg bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] text-[#000000] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingBag size={13} />
                      <span>Vender</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditProduct(p)}
                      className="w-9 h-9 rounded-lg bg-white/[0.04] border border-white/[0.1] text-zinc-300 flex items-center justify-center cursor-pointer"
                      title="Editar"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProduct(p)}
                      className="w-9 h-9 rounded-lg bg-white/[0.04] border border-white/[0.1] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                      title="Remover"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Tabela Expandida Desktop (Apenas Disponíveis) */}
      <div className="hidden lg:block glass-card overflow-hidden border-[#23272F]">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02] text-[11px] font-semibold uppercase tracking-wider text-zinc-400 h-12">
                <th className="px-5 py-3">Produto / Modelo</th>
                <th className="px-4 py-3 text-center w-36">Categoria</th>
                <th className="px-4 py-3 text-center w-32">Custo Un.</th>
                <th className="px-4 py-3 text-center w-36">Total Investido</th>
                <th className="px-4 py-3 text-center w-32">Valor Venda</th>
                <th className="px-4 py-3 text-center w-40">Quantidade</th>
                <th className="px-4 py-3 text-center w-28">Status</th>
                <th className="px-5 py-3 text-right w-40">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-zinc-200">
              {availableStockProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-16 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Package size={40} className="text-zinc-600" />
                      <h4 className="text-sm font-semibold text-white">Nenhum ativo disponível no estoque</h4>
                      <p className="text-xs text-zinc-500">
                        Refine sua busca, cadastre um novo aparelho ou use &quot;Importar da MV Lock&quot;.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                availableStockProducts.map((p) => {
                  const qty = p.quantity !== undefined ? p.quantity : 1;

                  const handleIncrement = () => {
                    const newQty = qty + 1;
                    onUpdateProduct(p.id, { quantity: newQty, status: 'Disponivel' });
                    onShowToast(`Estoque de "${p.name}" atualizado para ${newQty}.`);
                  };

                  const handleDecrement = () => {
                    if (qty <= 0) return;
                    const newQty = qty - 1;
                    onUpdateProduct(p.id, { quantity: newQty, status: newQty > 0 ? 'Disponivel' : 'Vendido' });
                    onShowToast(
                      newQty > 0
                        ? `Estoque de "${p.name}" atualizado para ${newQty}.`
                        : `"${p.name}" marcado como vendido e removido da lista disponível.`
                    );
                  };

                  const handleQtyChange = (valStr: string) => {
                    const newQty = Math.max(0, parseInt(valStr) || 0);
                    onUpdateProduct(p.id, { quantity: newQty, status: newQty > 0 ? 'Disponivel' : 'Vendido' });
                  };

                  return (
                    <tr key={p.id} className="hover:bg-white/[0.02] transition-colors h-16">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative group/avatar w-10 h-10 rounded-xl border border-[#23272F] bg-[#000000] overflow-hidden flex items-center justify-center shrink-0">
                            {p.photo ? (
                              <img
                                src={p.photo}
                                alt={p.name}
                                className="w-full h-full object-cover group-hover/avatar:scale-105 transition-transform duration-200"
                              />
                            ) : (
                              <Package size={18} className="text-zinc-500 group-hover/avatar:text-white transition-colors" />
                            )}
                            <button
                              type="button"
                              onClick={() => onEditProduct(p)}
                              className="absolute inset-0 bg-black/75 opacity-0 group-hover/avatar:opacity-100 flex items-center justify-center text-white transition-opacity cursor-pointer"
                              title="Alterar Imagem"
                            >
                              <Camera size={13} className="text-white" />
                            </button>
                          </div>
                          <div className="flex flex-col min-w-0 w-full max-w-[270px]">
                            <input
                              key={`${p.id}-name-${p.name}`}
                              type="text"
                              defaultValue={p.name}
                              onBlur={(e) => {
                                const newName = e.target.value.trim();
                                if (newName && newName !== p.name) {
                                  onUpdateProduct(p.id, { name: newName });
                                  onShowToast(`Nome atualizado para "${newName}"`);
                                }
                              }}
                              className="bg-transparent border border-transparent hover:border-white/[0.1] focus:border-[#D1D5DB]/70 focus:bg-[#000000] text-sm font-semibold text-white py-1 px-2 rounded-lg w-full transition-colors outline-none"
                              placeholder="Nome do Produto"
                            />
                            {(p.category === 'Celular' || Boolean(p.imei)) && (
                              <div className="flex items-center gap-1.5 px-2 mt-0.5">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 shrink-0">
                                  IMEI
                                </span>
                                <input
                                  key={`${p.id}-imei-${p.imei || ''}`}
                                  type="text"
                                  maxLength={64}
                                  defaultValue={p.imei || ''}
                                  onBlur={(e) => {
                                    const newImei = e.target.value.trim().slice(0, 64);
                                    if (newImei !== (p.imei || '')) {
                                      onUpdateProduct(p.id, { imei: newImei });
                                      onShowToast(
                                        newImei ? `IMEI de "${p.name}" atualizado.` : `IMEI de "${p.name}" removido.`
                                      );
                                    }
                                  }}
                                  className="bg-transparent border border-transparent hover:border-white/[0.1] focus:border-[#D1D5DB]/70 focus:bg-[#000000] text-[11px] font-mono text-zinc-300 py-0.5 px-1.5 rounded-md w-full transition-colors outline-none tabular-figure"
                                  placeholder="Preencher IMEI..."
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <select
                          value={p.category}
                          onChange={(e) => {
                            onUpdateProduct(p.id, { category: e.target.value });
                            onShowToast(`Categoria de "${p.name}" alterada para ${e.target.value}`);
                          }}
                          className="h-9 w-full max-w-[130px] bg-[#000000] border border-[#23272F] rounded-lg px-2.5 text-xs font-medium text-zinc-200 focus:border-[#D1D5DB]/70 outline-none cursor-pointer"
                        >
                          <option value="Celular">Celular</option>
                          <option value="Eletrônico">Eletrônico</option>
                          <option value="Hardware">Hardware</option>
                          <option value="Acessório">Acessório</option>
                        </select>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center gap-1 bg-[#000000] border border-[#23272F] rounded-lg px-2.5 h-9 w-28 mx-auto focus-within:border-[#D1D5DB]/70 transition-colors">
                          <span className="text-[11px] text-[#9CA3AF] font-semibold">R$</span>
                          <input
                            type="number"
                            step="0.01"
                            defaultValue={p.cost !== undefined ? p.cost : 0}
                            onBlur={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              if (val !== p.cost) {
                                onUpdateProduct(p.id, { cost: val });
                                onShowToast(`Custo de "${p.name}" atualizado!`);
                              }
                            }}
                            className="bg-transparent text-xs font-semibold text-white outline-none w-full min-w-0 tabular-figure"
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex flex-col items-center">
                          <span className="text-xs font-semibold text-[#E5E7EB] tabular-figure">
                            {money((Number(p.cost) || 0) * qty)}
                          </span>
                          <span className="text-[10px] text-zinc-500 tabular-figure">
                            {qty}x de {money(Number(p.cost) || 0)}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center gap-1 bg-[#000000] border border-[#23272F] rounded-lg px-2.5 h-9 w-28 mx-auto focus-within:border-white/60 transition-colors">
                          <span className="text-[11px] text-[#D1D5DB] font-semibold">R$</span>
                          <input
                            type="number"
                            step="0.01"
                            defaultValue={p.sale}
                            onBlur={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              if (val !== p.sale) {
                                onUpdateProduct(p.id, { sale: val });
                                onShowToast(`Preço de "${p.name}" atualizado.`);
                              }
                            }}
                            className="bg-transparent text-xs font-bold text-white outline-none w-full min-w-0 tabular-figure"
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5 w-32 mx-auto">
                          <button
                            type="button"
                            onClick={handleDecrement}
                            disabled={qty <= 0}
                            className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.1] hover:border-red-500/40 text-zinc-300 hover:text-red-400 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer flex items-center justify-center"
                            title="Diminuir Estoque"
                          >
                            <Minus size={12} />
                          </button>
                          <input
                            type="number"
                            value={qty}
                            onChange={(e) => handleQtyChange(e.target.value)}
                            onBlur={() => onShowToast(`Estoque de "${p.name}" atualizado.`)}
                            className="w-11 h-8 bg-[#000000] border border-[#23272F] rounded-lg text-center font-bold text-xs text-white focus:border-[#D1D5DB]/70 tabular-figure [-moz-appearance:_textfield] [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={handleIncrement}
                            className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.1] hover:border-emerald-500/40 text-zinc-300 hover:text-emerald-400 transition-colors cursor-pointer flex items-center justify-center"
                            title="Aumentar Estoque"
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          <span>Disponível</span>
                        </span>
                      </td>

                      <td className="px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSellProduct(p)}
                            className="h-8 px-2.5 rounded-lg border border-white/25 bg-white/[0.08] hover:bg-white hover:text-[#000000] text-white flex items-center gap-1 transition-colors cursor-pointer text-xs font-semibold"
                            title="Registrar venda deste produto"
                          >
                            <ShoppingBag size={12} />
                            <span>Vender</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditProduct(p)}
                            className="w-8 h-8 rounded-lg border border-[#23272F] text-zinc-400 hover:text-white hover:border-white/30 flex items-center justify-center transition-colors cursor-pointer bg-white/[0.02]"
                            title="Editar produto"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(p)}
                            className="w-8 h-8 rounded-lg border border-white/[0.1] text-zinc-400 hover:text-red-400 hover:border-red-500/40 flex items-center justify-center transition-colors cursor-pointer bg-white/[0.02]"
                            title="Remover produto"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Portal Modal: Importar da MV Lock (Mobile-Safe: fixed inset-0 z-50, bg-black/80, max-h-[85dvh]) */}
      {showMvLockModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 pb-20 sm:pb-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleCloseMvLockModal();
            }}
          >
            <div className="w-full max-w-3xl max-h-[85dvh] overflow-y-auto overscroll-contain bg-[#0E1014] border border-[#23272F] rounded-2xl shadow-2xl flex flex-col">
              {/* Header */}
              <div className="sticky top-0 z-10 bg-[#0E1014] px-5 sm:px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white/[0.08] border border-white/[0.14] text-[#E5E7EB] flex items-center justify-center shrink-0">
                    <FileSpreadsheet size={18} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-white tracking-tight truncate">
                      Importar da MV Lock
                    </h2>
                    <p className="text-[11px] sm:text-xs text-zinc-400 truncate">
                      Cole a tabela copiada da MV Lock ou envie um arquivo CSV / TXT exportado
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseMvLockModal}
                  disabled={isImporting}
                  className="w-9 h-9 rounded-lg border border-[#23272F] bg-white/[0.04] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-40"
                  aria-label="Fechar importação MV Lock"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 sm:p-6 flex flex-col gap-5">
                {/* Área de Texto + Upload */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">
                      Dados da Tabela MV Lock (Ctrl+V ou arquivo)
                    </label>
                    {mvLockFileName && (
                      <span className="text-[11px] text-[#D1D5DB] truncate max-w-[220px]">
                        Arquivo: {mvLockFileName}
                      </span>
                    )}
                  </div>

                  <textarea
                    rows={5}
                    value={mvLockRawText}
                    onChange={(e) => {
                      setMvLockRawText(e.target.value);
                      if (!e.target.value) setMvLockFileName('');
                    }}
                    placeholder={
                      'Cole aqui as linhas copiadas da tabela do painel MV Lock...\nExemplo:\niPhone 15 Pro Max\t256GB\tTitânio Natural\t356789012345678\tF2L9X1ABCD\tDesbloqueado\niPhone 14\t128GB\tMeia-noite\t359123456789012\tDisponível'
                    }
                    className="fintech-input w-full min-h-[130px] py-3 px-3.5 text-xs font-mono leading-relaxed resize-y"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.txt,text/csv,text/plain"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-[#23272F] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <Upload size={14} className="text-[#E5E7EB]" />
                        <span>Enviar arquivo CSV / TXT</span>
                      </button>

                      {mvLockRawText.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setMvLockRawText('');
                            setMvLockFileName('');
                            setDraftEdits({});
                          }}
                          className="h-9 px-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-[#23272F] text-zinc-400 hover:text-white text-xs font-medium cursor-pointer"
                        >
                          Limpar texto
                        </button>
                      )}
                    </div>

                    <span className="text-[11px] text-zinc-500">
                      Cabeçalhos e aparelhos bloqueados/vendidos são filtrados automaticamente
                    </span>
                  </div>
                </div>

                {/* Pré-visualização */}
                {mvLockRawText.trim() !== '' && (
                  <div className="flex flex-col gap-3 pt-3 border-t border-white/[0.08]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-white">
                          Aparelhos Reconhecidos ({resolvedDevices.length})
                        </h3>
                        <p className="text-[11px] text-zinc-400 mt-0.5 tabular-figure">
                          {selectedDevicesToImport.length} selecionado(s) para importar
                          {duplicateCount > 0 ? ` · ${duplicateCount} já cadastrado(s) bloqueado(s)` : ''}
                        </p>
                      </div>

                      {resolvedDevices.some((d) => !d.isDuplicate) && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleAllSelectable(true)}
                            className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-[#23272F] text-[11px] font-semibold text-zinc-200 cursor-pointer"
                          >
                            Marcar todos
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAllSelectable(false)}
                            className="h-8 px-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-[#23272F] text-[11px] font-medium text-zinc-400 cursor-pointer"
                          >
                            Desmarcar
                          </button>
                        </div>
                      )}
                    </div>

                    {resolvedDevices.length === 0 ? (
                      <div className="p-6 rounded-xl bg-[#000000]/60 border border-[#23272F] text-center flex flex-col items-center gap-2">
                        <Smartphone size={24} className="text-zinc-600" />
                        <p className="text-xs font-semibold text-zinc-300">
                          Nenhum aparelho disponível foi identificado neste conteúdo
                        </p>
                        <p className="text-[11px] text-zinc-500 max-w-md">
                          Verifique se a tabela contém modelo e IMEI de 15 dígitos e se os itens não estão marcados como bloqueados ou vendidos.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {resolvedDevices.map((item) => (
                          <div
                            key={item.tempId}
                            className={`p-3.5 rounded-xl border transition-colors ${
                              item.isDuplicate
                                ? 'bg-[#000000]/50 border-[#23272F] opacity-70'
                                : item.isSelected
                                  ? 'bg-[#000000]/80 border-white/[0.22]'
                                  : 'bg-[#000000]/50 border-[#23272F]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                <button
                                  type="button"
                                  disabled={item.isDuplicate}
                                  onClick={() =>
                                    updateRowDraft(item.draftKey, { selected: !item.isSelected })
                                  }
                                  className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                    item.isDuplicate
                                      ? 'border-[#23272F] bg-white/[0.03] text-zinc-600 cursor-not-allowed'
                                      : item.isSelected
                                        ? 'border-white bg-white text-[#000000] cursor-pointer'
                                        : 'border-white/[0.25] bg-transparent text-transparent cursor-pointer'
                                  }`}
                                  aria-label={`Selecionar ${item.displayName}`}
                                >
                                  <Check size={13} strokeWidth={3} />
                                </button>

                                <div className="w-11 h-11 rounded-lg border border-[#23272F] bg-[#000000] overflow-hidden shrink-0">
                                  <img
                                    src={item.thumbnail}
                                    alt={item.displayName}
                                    className="w-full h-full object-cover"
                                  />
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <strong className="text-xs sm:text-sm font-bold text-white truncate">
                                      {item.model}
                                    </strong>
                                    {item.capacity && (
                                      <span className="text-[11px] font-semibold text-[#E5E7EB] tabular-figure">
                                        {item.capacity}
                                      </span>
                                    )}
                                    {item.color && (
                                      <span className="text-[11px] text-zinc-400">
                                        · {item.color}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-zinc-400 font-mono tabular-figure">
                                    <span>IMEI: {item.imei || 'Não informado'}</span>
                                    {item.serialNumber && <span>Série: {item.serialNumber}</span>}
                                  </div>
                                </div>
                              </div>

                              {item.isDuplicate && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/12 border border-amber-500/30 text-[10px] font-semibold text-amber-300 shrink-0">
                                  <AlertTriangle size={11} className="text-amber-400" />
                                  <span>{item.duplicateReason || 'Já cadastrado'}</span>
                                </span>
                              )}
                            </div>

                            {!item.isDuplicate && item.isSelected && (
                              <div className="grid grid-cols-2 gap-2.5 mt-3 pt-2.5 border-t border-white/[0.06]">
                                <div className="flex flex-col gap-1">
                                  <label className="text-[10px] font-medium text-zinc-400 uppercase tracking-wider">
                                    Custo Un. (R$) · Opcional
                                  </label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={item.costInput}
                                    onChange={(e) =>
                                      updateRowDraft(item.draftKey, { cost: e.target.value })
                                    }
                                    placeholder="0,00"
                                    className="fintech-input h-9 text-xs tabular-figure"
                                  />
                                </div>
                                <div className="flex flex-col gap-1">
                                  <label className="text-[10px] font-medium text-zinc-300 uppercase tracking-wider">
                                    Valor de Venda (R$) · Opcional
                                  </label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={item.saleInput}
                                    onChange={(e) =>
                                      updateRowDraft(item.draftKey, { sale: e.target.value })
                                    }
                                    placeholder="0,00"
                                    className="fintech-input h-9 text-xs text-white font-semibold tabular-figure"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="sticky bottom-0 z-10 bg-[#0E1014] px-5 sm:px-6 py-4 border-t border-white/[0.08] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-[11px] text-zinc-400 tabular-figure text-center sm:text-left">
                  {selectedDevicesToImport.length > 0
                    ? `${selectedDevicesToImport.length} aparelho(s) pronto(s) para entrar como Disponível`
                    : 'Cole os dados ou envie o CSV/TXT da MV Lock'}
                </span>

                <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={handleCloseMvLockModal}
                    className="h-10 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-[#23272F] text-zinc-300 font-semibold text-xs cursor-pointer disabled:opacity-40"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={selectedDevicesToImport.length === 0 || isImporting}
                    onClick={handleConfirmImport}
                    className="h-10 px-5 rounded-xl bg-gradient-to-br from-[#FFFFFF] to-[#D1D5DB] hover:brightness-95 text-[#000000] font-bold text-xs shadow-[0_4px_16px_rgba(255,255,255,0.14)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    {isImporting ? 'Importando...' : 'Confirmar Importação'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
