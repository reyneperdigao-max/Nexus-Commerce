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
          color: (item.color || '').trim().slice(0, 80) || undefined,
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
    <div className="flex flex-col gap-5 animate-view-enter">
      {/* Header & Barra de Ações */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">Estoque de Produtos</h1>
            <p className="text-xs sm:text-[13px] text-zinc-300 mt-0.5">
              Ativos disponíveis em estoque, capital alocado e importação MV Lock
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => setShowMvLockModal(true)}
              className="h-10 px-3.5 bg-[#121215] hover:bg-white/[0.08] border border-white/[0.12] text-zinc-100 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet size={14} className="text-zinc-300 shrink-0" />
              <span className="truncate">Importar da MV Lock</span>
            </button>

            <button
              type="button"
              onClick={onNewProduct}
              className="h-10 px-4 bg-white hover:bg-zinc-200 text-[#09090B] rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>Novo Produto</span>
            </button>
          </div>
        </div>

        {/* Barra de Busca e Ações Secundárias */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              size={15}
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar no estoque por modelo ou IMEI..."
              className="h-10 w-full bg-[#121215] border border-white/[0.10] focus:border-white/30 rounded-xl pl-10 pr-4 text-xs sm:text-sm text-white placeholder:text-zinc-400 outline-none transition-colors"
            />
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenCapitalManager}
              className="h-10 px-3 bg-[#121215] hover:bg-white/[0.06] border border-white/[0.10] text-zinc-200 rounded-xl text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Ajustar valores investidos em lote"
            >
              <SlidersHorizontal size={13} className="text-zinc-400 shrink-0" />
              <span className="truncate">Custos</span>
            </button>

            <button
              type="button"
              onClick={onQuickPayment}
              className="h-10 px-3 bg-[#121215] hover:bg-white/[0.06] border border-white/[0.10] text-zinc-200 rounded-xl text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Quitar parcela pendente"
            >
              <DollarSign size={13} className="text-zinc-400 shrink-0" />
              <span className="truncate">Quitar</span>
            </button>

            <button
              type="button"
              onClick={onQuickAdvance}
              className="h-10 px-3 bg-[#121215] hover:bg-white/[0.06] border border-white/[0.10] text-zinc-200 rounded-xl text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Antecipar parcelas"
            >
              <Zap size={13} className="text-zinc-400 shrink-0" />
              <span className="truncate">Antecipar</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPIs Financeiros de Estoque (Padrão Executivo Nexus Private) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="bg-[#121215] border border-white/[0.10] rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-zinc-200">
              <Boxes size={16} />
            </div>
            <button
              type="button"
              onClick={onOpenCapitalManager}
              className="h-7 px-2.5 bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-200 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal size={11} />
              <span>Custos</span>
            </button>
          </div>
          <div>
            <span className="text-[11px] sm:text-xs font-medium text-zinc-300 block">Capital em Estoque</span>
            <strong className="text-lg sm:text-2xl font-bold text-white tracking-tight tabular-figure tabular-nums block mt-0.5">
              {money(stockFinancials.totalInvested)}
            </strong>
            <p className="text-[11px] text-zinc-400 mt-1 hidden sm:block">Custo total das unidades disponíveis</p>
          </div>
        </div>

        <div className="bg-[#121215] border border-white/[0.10] rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-zinc-200">
              <TrendingUp size={16} />
            </div>
            <span className="text-[11px] font-medium text-zinc-300">Venda</span>
          </div>
          <div>
            <span className="text-[11px] sm:text-xs font-medium text-zinc-300 block">Faturamento Projetado</span>
            <strong className="text-lg sm:text-2xl font-bold text-white tracking-tight tabular-figure tabular-nums block mt-0.5">
              {money(stockFinancials.totalProjectedSale)}
            </strong>
            <p className="text-[11px] text-zinc-400 mt-1 hidden sm:block">Potencial bruto dos itens disponíveis</p>
          </div>
        </div>

        <div className="bg-[#121215] border border-white/[0.12] rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-zinc-200">
              <BadgeDollarSign size={16} />
            </div>
            <span className="text-[11px] font-semibold text-zinc-200 tabular-figure tabular-nums">
              {stockFinancials.marginPct}% margem
            </span>
          </div>
          <div>
            <span className="text-[11px] sm:text-xs font-medium text-zinc-300 block">Lucro Bruto Estimado</span>
            <strong className="text-lg sm:text-2xl font-bold text-white tracking-tight tabular-figure tabular-nums block mt-0.5">
              {money(stockFinancials.totalProjectedProfit)}
            </strong>
            <p className="text-[11px] text-zinc-400 mt-1 hidden sm:block">Receita prevista menos custo de entrada</p>
          </div>
        </div>

        <div className="bg-[#121215] border border-white/[0.10] rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-center text-zinc-200">
              <Package size={16} />
            </div>
            <span className="text-[11px] font-medium text-zinc-300 tabular-figure tabular-nums">
              {stockFinancials.availableModels} {stockFinancials.availableModels === 1 ? 'modelo' : 'modelos'}
            </span>
          </div>
          <div>
            <span className="text-[11px] sm:text-xs font-medium text-zinc-300 block">Volume Físico</span>
            <strong className="text-lg sm:text-2xl font-bold text-white tracking-tight tabular-figure tabular-nums block mt-0.5">
              {stockFinancials.totalUnits}{' '}
              <span className="text-xs sm:text-sm font-medium text-zinc-300">un.</span>
            </strong>
            <p className="text-[11px] text-zinc-400 mt-1 hidden sm:block">Ativos disponíveis para venda</p>
          </div>
        </div>
      </div>

      {/* Lista Mobile (Cards Responsivos - Apenas Disponíveis) */}
      <div className="flex flex-col gap-2.5 lg:hidden">
        {availableStockProducts.length === 0 ? (
          <div className="bg-[#121215] border border-white/[0.10] rounded-2xl p-10 text-center flex flex-col items-center gap-3">
            <Package size={36} className="text-zinc-400" />
            <h4 className="text-sm font-semibold text-white">Nenhum ativo disponível no estoque</h4>
            <p className="text-xs text-zinc-400 max-w-sm">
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
              <div key={p.id} className="bg-[#121215] border border-white/[0.10] rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl border border-white/[0.12] bg-[#09090B] overflow-hidden flex items-center justify-center shrink-0">
                      {p.photo ? (
                        <img src={p.photo} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <Package size={19} className="text-zinc-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-white truncate">{p.name}</h4>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="text-xs text-zinc-300">{p.category}</span>
                        {p.color && (
                          <span className="text-[11px] text-zinc-200 bg-white/[0.05] border border-white/[0.10] px-1.5 py-0.5 rounded-md">
                            {p.color}
                          </span>
                        )}
                        {p.imei ? (
                          <span className="text-[11px] font-mono text-zinc-200 bg-[#09090B] border border-white/[0.10] px-1.5 py-0.5 rounded-md truncate max-w-[190px] tabular-figure tabular-nums">
                            IMEI: {p.imei}
                          </span>
                        ) : p.category === 'Celular' ? (
                          <button
                            type="button"
                            onClick={() => onEditProduct(p)}
                            className="text-[11px] text-zinc-200 hover:text-white underline decoration-white/40 underline-offset-2 cursor-pointer"
                          >
                            + Informar IMEI
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.12] text-[11px] font-medium text-zinc-200 shrink-0">
                    Disponível
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/[0.08] text-xs">
                  <div>
                    <span className="text-[11px] text-zinc-400 block">Custo Un.</span>
                    <strong className="text-zinc-100 font-semibold tabular-figure tabular-nums block mt-0.5">
                      {money(Number(p.cost) || 0)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-zinc-400 block">Investido</span>
                    <strong className="text-zinc-100 font-semibold tabular-figure tabular-nums block mt-0.5">
                      {money((Number(p.cost) || 0) * qty)}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-zinc-400 block">Venda</span>
                    <strong className="text-white font-bold tabular-figure tabular-nums block mt-0.5">
                      {money(p.sale)}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.08]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleDecrement}
                      disabled={qty <= 0}
                      className="w-9 h-9 rounded-lg bg-[#09090B] border border-white/[0.12] text-zinc-200 hover:text-white hover:border-white/30 disabled:opacity-30 flex items-center justify-center cursor-pointer transition-colors"
                      aria-label="Diminuir estoque"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-8 text-center text-sm font-bold text-white tabular-figure tabular-nums">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={handleIncrement}
                      className="w-9 h-9 rounded-lg bg-[#09090B] border border-white/[0.12] text-zinc-200 hover:text-white hover:border-white/30 flex items-center justify-center cursor-pointer transition-colors"
                      aria-label="Aumentar estoque"
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSellProduct(p)}
                      className="h-9 px-3 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ShoppingBag size={13} />
                      <span>Vender</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditProduct(p)}
                      className="w-9 h-9 rounded-lg bg-white/[0.05] border border-white/[0.12] text-zinc-200 hover:text-white hover:border-white/30 flex items-center justify-center cursor-pointer transition-colors"
                      title="Editar"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProduct(p)}
                      className="w-9 h-9 rounded-lg bg-white/[0.05] border border-white/[0.12] text-zinc-300 hover:text-white hover:border-white/30 flex items-center justify-center cursor-pointer transition-colors"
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
      <div className="hidden lg:block bg-[#121215] border border-white/[0.10] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-white/[0.10] bg-white/[0.03] text-[11px] font-semibold uppercase tracking-wider text-zinc-300 h-12">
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
            <tbody className="divide-y divide-white/[0.06] text-zinc-100">
              {availableStockProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-16 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Package size={40} className="text-zinc-400" />
                      <h4 className="text-sm font-semibold text-white">Nenhum ativo disponível no estoque</h4>
                      <p className="text-xs text-zinc-400">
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
                          <div className="relative group/avatar w-10 h-10 rounded-xl border border-white/[0.12] bg-[#09090B] overflow-hidden flex items-center justify-center shrink-0">
                            {p.photo ? (
                              <img
                                src={p.photo}
                                alt={p.name}
                                className="w-full h-full object-cover group-hover/avatar:scale-105 transition-transform duration-200"
                              />
                            ) : (
                              <Package size={18} className="text-zinc-400 group-hover/avatar:text-white transition-colors" />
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
                              className="bg-transparent border border-transparent hover:border-white/[0.12] focus:border-white/40 focus:bg-[#09090B] text-sm font-semibold text-white py-1 px-2 rounded-lg w-full transition-colors outline-none"
                              placeholder="Nome do Produto"
                            />
                            {(p.category === 'Celular' || Boolean(p.imei) || Boolean(p.color)) && (
                              <div className="flex flex-col gap-0.5 px-2 mt-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 shrink-0">
                                    Cor
                                  </span>
                                  <input
                                    key={`${p.id}-color-${p.color || ''}`}
                                    type="text"
                                    maxLength={80}
                                    defaultValue={p.color || ''}
                                    onBlur={(e) => {
                                      const newColor = e.target.value.trim().slice(0, 80);
                                      if (newColor !== (p.color || '')) {
                                        onUpdateProduct(p.id, { color: newColor });
                                        onShowToast(
                                          newColor
                                            ? `Cor de "${p.name}" atualizada para ${newColor}.`
                                            : `Cor de "${p.name}" removida.`
                                        );
                                      }
                                    }}
                                    className="bg-transparent border border-transparent hover:border-white/[0.12] focus:border-white/40 focus:bg-[#09090B] text-[11px] text-zinc-200 py-0.5 px-1.5 rounded-md w-full transition-colors outline-none"
                                    placeholder="Cor do aparelho..."
                                  />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 shrink-0">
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
                                    className="bg-transparent border border-transparent hover:border-white/[0.12] focus:border-white/40 focus:bg-[#09090B] text-[11px] font-mono text-zinc-200 py-0.5 px-1.5 rounded-md w-full transition-colors outline-none tabular-figure tabular-nums"
                                    placeholder="Preencher IMEI..."
                                  />
                                </div>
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
                          className="h-9 w-full max-w-[130px] bg-[#09090B] border border-white/[0.12] rounded-lg px-2.5 text-xs font-medium text-zinc-100 focus:border-white/40 outline-none cursor-pointer [color-scheme:dark]"
                        >
                          <option value="Celular">Celular</option>
                          <option value="Eletrônico">Eletrônico</option>
                          <option value="Hardware">Hardware</option>
                          <option value="Acessório">Acessório</option>
                        </select>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center gap-1 bg-[#09090B] border border-white/[0.12] rounded-lg px-2.5 h-9 w-28 mx-auto focus-within:border-white/40 transition-colors">
                          <span className="text-[11px] text-zinc-400 font-semibold">R$</span>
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
                            className="bg-transparent text-xs font-semibold text-white outline-none w-full min-w-0 tabular-figure tabular-nums"
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex flex-col items-center">
                          <span className="text-xs font-semibold text-white tabular-figure tabular-nums">
                            {money((Number(p.cost) || 0) * qty)}
                          </span>
                          <span className="text-[10px] text-zinc-400 tabular-figure tabular-nums">
                            {qty}x de {money(Number(p.cost) || 0)}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center gap-1 bg-[#09090B] border border-white/[0.12] rounded-lg px-2.5 h-9 w-28 mx-auto focus-within:border-white/50 transition-colors">
                          <span className="text-[11px] text-zinc-300 font-semibold">R$</span>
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
                            className="bg-transparent text-xs font-bold text-white outline-none w-full min-w-0 tabular-figure tabular-nums"
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5 w-32 mx-auto">
                          <button
                            type="button"
                            onClick={handleDecrement}
                            disabled={qty <= 0}
                            className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.12] hover:border-white/30 text-zinc-200 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer flex items-center justify-center"
                            title="Diminuir Estoque"
                          >
                            <Minus size={12} />
                          </button>
                          <input
                            type="number"
                            value={qty}
                            onChange={(e) => handleQtyChange(e.target.value)}
                            onBlur={() => onShowToast(`Estoque de "${p.name}" atualizado.`)}
                            className="w-11 h-8 bg-[#09090B] border border-white/[0.12] rounded-lg text-center font-bold text-xs text-white focus:border-white/40 tabular-figure tabular-nums [-moz-appearance:_textfield] [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={handleIncrement}
                            className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.12] hover:border-white/30 text-zinc-200 hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                            title="Aumentar Estoque"
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.12] text-[11px] font-medium text-zinc-200">
                          Disponível
                        </span>
                      </td>

                      <td className="px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSellProduct(p)}
                            className="h-8 px-2.5 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] flex items-center gap-1 transition-colors cursor-pointer text-xs font-bold"
                            title="Registrar venda deste produto"
                          >
                            <ShoppingBag size={12} />
                            <span>Vender</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditProduct(p)}
                            className="w-8 h-8 rounded-lg border border-white/[0.12] text-zinc-300 hover:text-white hover:border-white/30 flex items-center justify-center transition-colors cursor-pointer bg-white/[0.04]"
                            title="Editar produto"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(p)}
                            className="w-8 h-8 rounded-lg border border-white/[0.12] text-zinc-300 hover:text-red-300 hover:border-red-500/40 flex items-center justify-center transition-colors cursor-pointer bg-white/[0.04]"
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
            <div className="w-full max-w-3xl max-h-[85dvh] overflow-y-auto overscroll-contain bg-[#121215] border border-white/[0.12] rounded-2xl shadow-2xl flex flex-col">
              {/* Header */}
              <div className="sticky top-0 z-10 bg-[#121215] px-5 sm:px-6 py-4 border-b border-white/[0.10] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white/[0.08] border border-white/[0.14] text-zinc-100 flex items-center justify-center shrink-0">
                    <FileSpreadsheet size={18} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-white tracking-tight truncate">
                      Importar da MV Lock
                    </h2>
                    <p className="text-[11px] sm:text-xs text-zinc-300 truncate">
                      Cole a tabela copiada da MV Lock ou envie um arquivo CSV / TXT exportado
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseMvLockModal}
                  disabled={isImporting}
                  className="w-9 h-9 rounded-lg border border-white/[0.12] bg-white/[0.05] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-40"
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
                    <label className="text-xs font-medium text-zinc-200">
                      Dados da Tabela MV Lock (Ctrl+V ou arquivo)
                    </label>
                    {mvLockFileName && (
                      <span className="text-[11px] text-zinc-300 truncate max-w-[220px]">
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
                        className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <Upload size={14} className="text-zinc-200" />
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
                          className="h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.10] text-zinc-300 hover:text-white text-xs font-medium cursor-pointer"
                        >
                          Limpar texto
                        </button>
                      )}
                    </div>

                    <span className="text-[11px] text-zinc-400">
                      Cabeçalhos e aparelhos bloqueados/vendidos são filtrados automaticamente
                    </span>
                  </div>
                </div>

                {/* Pré-visualização */}
                {mvLockRawText.trim() !== '' && (
                  <div className="flex flex-col gap-3 pt-3 border-t border-white/[0.10]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-white">
                          Aparelhos Reconhecidos ({resolvedDevices.length})
                        </h3>
                        <p className="text-[11px] text-zinc-300 mt-0.5 tabular-figure tabular-nums">
                          {selectedDevicesToImport.length} selecionado(s) para importar
                          {duplicateCount > 0 ? ` · ${duplicateCount} já cadastrado(s) bloqueado(s)` : ''}
                        </p>
                      </div>

                      {resolvedDevices.some((d) => !d.isDuplicate) && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleAllSelectable(true)}
                            className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[11px] font-semibold text-zinc-100 cursor-pointer"
                          >
                            Marcar todos
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAllSelectable(false)}
                            className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.10] text-[11px] font-medium text-zinc-300 cursor-pointer"
                          >
                            Desmarcar
                          </button>
                        </div>
                      )}
                    </div>

                    {resolvedDevices.length === 0 ? (
                      <div className="p-6 rounded-xl bg-[#09090B] border border-white/[0.10] text-center flex flex-col items-center gap-2">
                        <Smartphone size={24} className="text-zinc-400" />
                        <p className="text-xs font-semibold text-zinc-200">
                          Nenhum aparelho disponível foi identificado neste conteúdo
                        </p>
                        <p className="text-[11px] text-zinc-400 max-w-md">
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
                                ? 'bg-[#09090B]/60 border-white/[0.08] opacity-75'
                                : item.isSelected
                                  ? 'bg-[#09090B] border-white/[0.22]'
                                  : 'bg-[#09090B]/70 border-white/[0.10]'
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
                                      ? 'border-white/[0.12] bg-white/[0.04] text-zinc-500 cursor-not-allowed'
                                      : item.isSelected
                                        ? 'border-white bg-white text-[#09090B] cursor-pointer'
                                        : 'border-white/[0.25] bg-transparent text-transparent cursor-pointer'
                                  }`}
                                  aria-label={`Selecionar ${item.displayName}`}
                                >
                                  <Check size={13} strokeWidth={3} />
                                </button>

                                <div className="w-11 h-11 rounded-lg border border-white/[0.12] bg-[#09090B] overflow-hidden shrink-0">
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
                                      <span className="text-[11px] font-semibold text-zinc-200 tabular-figure tabular-nums">
                                        {item.capacity}
                                      </span>
                                    )}
                                    {item.color && (
                                      <span className="text-[11px] text-zinc-300">
                                        · {item.color}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-zinc-300 font-mono tabular-figure tabular-nums">
                                    <span>IMEI: {item.imei || 'Não informado'}</span>
                                    {item.serialNumber && <span>Série: {item.serialNumber}</span>}
                                  </div>
                                </div>
                              </div>

                              {item.isDuplicate && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] border border-white/[0.14] text-[10px] font-semibold text-zinc-200 shrink-0">
                                  <AlertTriangle size={11} className="text-zinc-300" />
                                  <span>{item.duplicateReason || 'Já cadastrado'}</span>
                                </span>
                              )}
                            </div>

                            {!item.isDuplicate && item.isSelected && (
                              <div className="grid grid-cols-2 gap-2.5 mt-3 pt-2.5 border-t border-white/[0.08]">
                                <div className="flex flex-col gap-1">
                                  <label className="text-[10px] font-medium text-zinc-300 uppercase tracking-wider">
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
                                    className="fintech-input h-9 text-xs tabular-figure tabular-nums"
                                  />
                                </div>
                                <div className="flex flex-col gap-1">
                                  <label className="text-[10px] font-medium text-zinc-200 uppercase tracking-wider">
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
                                    className="fintech-input h-9 text-xs text-white font-semibold tabular-figure tabular-nums"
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
              <div className="sticky bottom-0 z-10 bg-[#121215] px-5 sm:px-6 py-4 border-t border-white/[0.10] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-[11px] text-zinc-300 tabular-figure tabular-nums text-center sm:text-left">
                  {selectedDevicesToImport.length > 0
                    ? `${selectedDevicesToImport.length} aparelho(s) pronto(s) para entrar como Disponível`
                    : 'Cole os dados ou envie o CSV/TXT da MV Lock'}
                </span>

                <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={handleCloseMvLockModal}
                    className="h-10 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.12] text-zinc-200 font-semibold text-xs cursor-pointer disabled:opacity-40"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={selectedDevicesToImport.length === 0 || isImporting}
                    onClick={handleConfirmImport}
                    className="h-10 px-5 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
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
