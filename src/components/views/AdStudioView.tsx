import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Eraser,
  ImagePlus,
  Loader2,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { Product, Settings } from '../../types';
import {
  AD_CANVAS_HEIGHT,
  AD_CANVAS_WIDTH,
  AdPosterData,
  exportAdPosterBlob,
  renderAdPosterToCanvas,
} from '../../lib/adCanvasRenderer';
import {
  processRealProductPhoto,
  ProcessedProductPhoto,
  removeBackgroundWithModel,
} from '../../lib/photoProcessor';

interface AdStudioViewProps {
  products: Product[];
  settings?: Settings;
  money: (val: number) => string;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

function isRealRasterPhoto(src?: string): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  if (!trimmed || trimmed.startsWith('data:image/svg+xml')) return false;
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  );
}

export function AdStudioView({
  products,
  money,
  onShowToast,
}: AdStudioViewProps) {
  const availableProducts = useMemo(
    () =>
      products.filter((p) => {
        const qty = p.quantity !== undefined ? p.quantity : p.status === 'Disponivel' ? 1 : 0;
        return qty > 0 && p.status !== 'Vendido';
      }),
    [products]
  );

  // 4 campos essenciais focados em vitrine de loja à vista
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [modelName, setModelName] = useState<string>('iPhone 14 Pro Max 256GB');
  const [cashPrice, setCashPrice] = useState<number>(4290);
  const [acceptsCrediario, setAcceptsCrediario] = useState<boolean>(true);
  const [acceptsCreditCard, setAcceptsCreditCard] = useState<boolean>(true);

  // Foto real anexada + processamento automático no navegador
  const [photoSrc, setPhotoSrc] = useState<string | null>(null);
  const [photoFileName, setPhotoFileName] = useState<string>('');
  const [processedPhoto, setProcessedPhoto] = useState<ProcessedProductPhoto | null>(null);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  // Remoção de fundo (ativa por padrão para vitrine limpa, alternável a qualquer momento)
  const [removeBackground, setRemoveBackground] = useState<boolean>(true);
  const [bgRemovalStatus, setBgRemovalStatus] = useState<'idle' | 'processing' | 'done' | 'fallback'>('idle');
  const [bgRemovalProgress, setBgRemovalProgress] = useState<number>(0);
  const [bgRemovalStage, setBgRemovalStage] = useState<string>('');

  // Ajuste manual recolhido (somente se necessário)
  const [showManualAdjust, setShowManualAdjust] = useState<boolean>(false);
  const [manualZoom, setManualZoom] = useState<number>(1);
  const [manualOffsetX, setManualOffsetX] = useState<number>(0);
  const [manualOffsetY, setManualOffsetY] = useState<number>(0);

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [copiedImage, setCopiedImage] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const neuralCacheRef = useRef<{
    src: string;
    cutoutCanvas: HTMLCanvasElement;
    cutoutBounds: ProcessedProductPhoto['cutoutBounds'];
  } | null>(null);
  const failedNeuralSrcRef = useRef<string | null>(null);
  const dragSessionRef = useRef<{
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
  } | null>(null);

  const posterData: AdPosterData = useMemo(
    () => ({
      modelName,
      cashPrice,
      acceptsCrediario,
      acceptsCreditCard,
      removeBackground,
      manualZoom,
      manualOffsetX,
      manualOffsetY,
    }),
    [
      modelName,
      cashPrice,
      acceptsCrediario,
      acceptsCreditCard,
      removeBackground,
      manualZoom,
      manualOffsetX,
      manualOffsetY,
    ]
  );

  // Carrega a foto real e executa detecção rápida de enquadramento
  useEffect(() => {
    if (!photoSrc) {
      setProcessedPhoto(null);
      setIsProcessingPhoto(false);
      setBgRemovalStatus('idle');
      setBgRemovalProgress(0);
      setBgRemovalStage('');
      setPhotoError(null);
      failedNeuralSrcRef.current = null;
      return;
    }

    let cancelled = false;
    setIsProcessingPhoto(true);
    setPhotoError(null);
    failedNeuralSrcRef.current = null;

    const img = new Image();
    if (photoSrc.startsWith('http://') || photoSrc.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      if (cancelled) return;
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        try {
          const result = processRealProductPhoto(img);
          if (cancelled) return;

          const cached = neuralCacheRef.current;
          if (cached && cached.src === photoSrc) {
            setProcessedPhoto({
              ...result,
              cutoutCanvas: cached.cutoutCanvas,
              cutoutBounds: cached.cutoutBounds,
              isNeuralCutout: true,
            });
            setBgRemovalStatus('done');
            setBgRemovalProgress(100);
            setBgRemovalStage('Fundo removido');
          } else {
            setProcessedPhoto(result);
            if (result.hasExistingAlpha) {
              setBgRemovalStatus('done');
              setBgRemovalProgress(100);
              setBgRemovalStage('Fundo transparente detectado');
            } else {
              setBgRemovalStatus('idle');
              setBgRemovalProgress(0);
              setBgRemovalStage('');
            }
          }
          setIsProcessingPhoto(false);
        } catch (err) {
          console.warn('Falha no recorte inicial, usando enquadramento padrão:', err);
          if (!cancelled) {
            setProcessedPhoto({
              originalImg: img,
              cutoutCanvas: null,
              subjectBounds: { x: 0.06, y: 0.06, width: 0.88, height: 0.88, centerX: 0.5, centerY: 0.5 },
              cutoutBounds: { x: 0.06, y: 0.06, width: 0.88, height: 0.88, centerX: 0.5, centerY: 0.5 },
              hasExistingAlpha: false,
            });
            setBgRemovalStatus('idle');
            setIsProcessingPhoto(false);
          }
        }
      });
    };

    img.onerror = () => {
      if (cancelled) return;
      setProcessedPhoto(null);
      setIsProcessingPhoto(false);
      setBgRemovalStatus('idle');
      setPhotoError('Não foi possível abrir essa imagem. Anexe o arquivo diretamente do seu aparelho.');
    };

    img.src = photoSrc;

    return () => {
      cancelled = true;
    };
  }, [photoSrc]);

  // Executa remoção neural de fundo no navegador quando ativa, preservando 100% o aparelho real
  useEffect(() => {
    if (!photoSrc || !processedPhoto || !removeBackground) return;
    if (processedPhoto.hasExistingAlpha || processedPhoto.isNeuralCutout) return;
    if (failedNeuralSrcRef.current === photoSrc) return;

    let cancelled = false;
    setBgRemovalStatus('processing');
    setBgRemovalProgress(5);
    setBgRemovalStage('Preparando remoção de fundo...');

    removeBackgroundWithModel(photoSrc, processedPhoto.originalImg, (pct, stageLabel) => {
      if (cancelled) return;
      setBgRemovalProgress(pct);
      setBgRemovalStage(stageLabel);
    })
      .then(({ cutoutCanvas, cutoutBounds }) => {
        if (cancelled) return;
        neuralCacheRef.current = { src: photoSrc, cutoutCanvas, cutoutBounds };
        setProcessedPhoto((prev) =>
          prev && prev.originalImg === processedPhoto.originalImg
            ? { ...prev, cutoutCanvas, cutoutBounds, isNeuralCutout: true }
            : prev
        );
        setBgRemovalStatus('done');
        setBgRemovalProgress(100);
        setBgRemovalStage('Fundo removido com nitidez');
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('Falha na remoção neural de fundo, mantendo recorte local:', err);
        failedNeuralSrcRef.current = photoSrc;
        setBgRemovalStatus('fallback');
        setBgRemovalProgress(0);
        setBgRemovalStage('Recorte local aplicado');
        onShowToast('Recorte local aplicado automaticamente.');
      });

    return () => {
      cancelled = true;
    };
  }, [photoSrc, processedPhoto, removeBackground, onShowToast]);

  // Atualiza prévia 1080x1920 sempre que campos ou foto processada mudam
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderAdPosterToCanvas(canvas, posterData, processedPhoto);

    let active = true;
    if (document.fonts?.ready) {
      document.fonts.ready
        .then(() => {
          if (active && previewCanvasRef.current) {
            renderAdPosterToCanvas(previewCanvasRef.current, posterData, processedPhoto);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [posterData, processedPhoto]);

  const resetManualAdjust = () => {
    setManualZoom(1);
    setManualOffsetX(0);
    setManualOffsetY(0);
  };

  const loadImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      onShowToast('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (!result) {
        onShowToast('Não foi possível ler a imagem selecionada.', 'error');
        return;
      }
      setPhotoSrc(result);
      setPhotoFileName(file.name);
      resetManualAdjust();
    };
    reader.onerror = () => {
      onShowToast('Erro ao carregar o arquivo de imagem.', 'error');
    };
    reader.readAsDataURL(file);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadImageFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadImageFile(file);
  };

  const handleSelectStockProduct = (productId: string) => {
    setSelectedProductId(productId);
    if (!productId) return;
    const prod = availableProducts.find((p) => p.id === productId);
    if (!prod) return;

    const fullModel = prod.color ? `${prod.name} · ${prod.color}` : prod.name;
    setModelName(fullModel);
    if (prod.sale > 0) {
      setCashPrice(prod.sale);
    }
    if (isRealRasterPhoto(prod.photo)) {
      setPhotoSrc(prod.photo!);
      setPhotoFileName(`${prod.name} (Estoque)`);
      resetManualAdjust();
      onShowToast('Modelo, valor e foto real carregados do estoque.');
    } else {
      onShowToast('Modelo e valor preenchidos. Anexe a foto real do aparelho.');
    }
  };

  const handleClearPhoto = () => {
    setPhotoSrc(null);
    setPhotoFileName('');
    setProcessedPhoto(null);
    setBgRemovalStatus('idle');
    setBgRemovalProgress(0);
    setBgRemovalStage('');
    neuralCacheRef.current = null;
    failedNeuralSrcRef.current = null;
    setPhotoError(null);
    resetManualAdjust();
  };

  // Arraste direto na prévia para ajuste fino quando necessário
  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!processedPhoto) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragSessionRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originOffsetX: manualOffsetX,
      originOffsetY: manualOffsetY,
    };
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const session = dragSessionRef.current;
    const canvas = previewCanvasRef.current;
    if (!session || !canvas) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const stageCssW = rect.width * (860 / AD_CANVAS_WIDTH);
    const stageCssH = rect.height * (840 / AD_CANVAS_HEIGHT);

    const deltaXPct = ((e.clientX - session.startX) / Math.max(1, stageCssW)) * 100;
    const deltaYPct = ((e.clientY - session.startY) / Math.max(1, stageCssH)) * 100;

    setManualOffsetX(Math.max(-40, Math.min(40, Math.round(session.originOffsetX + deltaXPct))));
    setManualOffsetY(Math.max(-40, Math.min(40, Math.round(session.originOffsetY + deltaYPct))));
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragSessionRef.current) {
      dragSessionRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
    }
  };

  const buildSafeFilename = () => {
    const slug = (modelName || 'APARELHO')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase()
      .slice(0, 32);
    return `ANUNCIO_NEXUS_${slug || 'PRODUTO'}_9X16.png`;
  };

  const ensureRealPhotoBeforeExport = (): boolean => {
    if (!processedPhoto) {
      onShowToast('Anexe a foto real do aparelho antes de exportar a arte.', 'error');
      fileInputRef.current?.click();
      return false;
    }
    return true;
  };

  const handleDownloadPNG = async () => {
    if (!ensureRealPhotoBeforeExport()) return;
    setIsExporting(true);
    try {
      const blob = await exportAdPosterBlob(posterData, processedPhoto, 'image/png');
      if (!blob) {
        onShowToast('Não foi possível exportar a imagem.', 'error');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = buildSafeFilename();
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      onShowToast('Arte 9:16 baixada em PNG (1080×1920).');
    } catch (err) {
      console.error('Erro ao baixar arte 9:16:', err);
      onShowToast('Erro ao gerar imagem para download.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareImage = async () => {
    if (!ensureRealPhotoBeforeExport()) return;
    setIsExporting(true);
    try {
      const blob = await exportAdPosterBlob(posterData, processedPhoto, 'image/png');
      if (!blob) {
        onShowToast('Não foi possível preparar a imagem.', 'error');
        return;
      }
      const filename = buildSafeFilename();
      const file = new File([blob], filename, { type: 'image/png' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${modelName || 'Oferta'} · Nexus Commerce`,
          text: `${modelName} — À vista ${money(cashPrice)}`,
        });
        onShowToast('Arte compartilhada com sucesso!');
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        onShowToast('Imagem salva para postar no Status ou Stories.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.error('Erro ao compartilhar arte 9:16:', err);
        onShowToast('Não foi possível abrir o compartilhamento.', 'error');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyImage = async () => {
    if (!ensureRealPhotoBeforeExport()) return;
    setIsExporting(true);
    try {
      const blob = await exportAdPosterBlob(posterData, processedPhoto, 'image/png');
      if (!blob) {
        onShowToast('Falha ao preparar imagem.', 'error');
        return;
      }
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedImage(true);
        onShowToast('Arte copiada! Cole diretamente no WhatsApp.');
        window.setTimeout(() => setCopiedImage(false), 2500);
      } else {
        onShowToast('Seu navegador não permite copiar imagem; use Baixar Arte 9:16.', 'error');
      }
    } catch (err) {
      console.error('Erro ao copiar imagem:', err);
      onShowToast('Não foi possível copiar a imagem automaticamente.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const hasManualOffset = manualZoom !== 1 || manualOffsetX !== 0 || manualOffsetY !== 0;
  const isBusyWithCutout = isProcessingPhoto || (removeBackground && bgRemovalStatus === 'processing');

  return (
    <div className="flex flex-col gap-5 sm:gap-6 animate-view-enter">
      {/* Cabeçalho */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Gerador de Anúncio 9:16
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-400 mt-0.5">
            Vitrine minimalista para Status do WhatsApp e Instagram Stories com a foto real do aparelho
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-400 tabular-nums">
          <span>Status · Stories</span>
          <span aria-hidden="true">·</span>
          <span>1080 × 1920 px</span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Coluna Esquerda: Apenas os 4 Campos Essenciais */}
        <div className="xl:col-span-5 bg-[#121215] border border-white/[0.10] rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
          {/* a) Foto real do aparelho */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200">
                Foto Real do Aparelho
              </span>
              {photoSrc && (
                <button
                  type="button"
                  onClick={handleClearPhoto}
                  className="h-7 px-2.5 rounded-lg bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] hover:border-red-500/30 text-zinc-300 hover:text-red-300 text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 size={12} />
                  <span>Remover</span>
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileInputChange}
              className="hidden"
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border border-dashed p-3.5 transition-colors cursor-pointer flex items-center gap-3.5 ${
                isDraggingFile
                  ? 'border-white bg-white/[0.08]'
                  : 'border-white/[0.18] bg-[#09090B] hover:border-white/40'
              }`}
            >
              {processedPhoto && photoSrc ? (
                <img
                  src={photoSrc}
                  alt={modelName || 'Aparelho'}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-lg object-cover border border-white/[0.12] shrink-0 bg-black"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-white/[0.05] border border-white/[0.10] text-zinc-200 flex items-center justify-center shrink-0">
                  <ImagePlus size={20} />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">
                  {isProcessingPhoto
                    ? 'Centralizando e isolando o aparelho...'
                    : processedPhoto
                      ? photoFileName || 'Foto real aplicada'
                      : 'Anexar foto real do aparelho'}
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {processedPhoto
                    ? 'Auto-enquadramento ativo · Clique para trocar'
                    : 'Envie ou arraste a imagem original (JPG, PNG, WebP)'}
                </p>
              </div>

              <span className="h-9 px-3 rounded-lg bg-white/[0.07] border border-white/[0.12] text-zinc-100 text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                <Upload size={13} />
                <span>{processedPhoto ? 'Trocar' : 'Enviar'}</span>
              </span>
            </div>

            {photoError && <p className="text-xs text-red-400">{photoError}</p>}

            {/* Toggle: Remover fundo da foto */}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={removeBackground}
                onClick={() => {
                  failedNeuralSrcRef.current = null;
                  setRemoveBackground((prev) => !prev);
                }}
                className={`h-11 px-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  removeBackground
                    ? 'bg-white/[0.08] border-white/[0.22] text-white'
                    : 'bg-[#09090B] border-white/[0.10] text-zinc-300 hover:border-white/25'
                }`}
              >
                <span className="flex items-center gap-2.5 text-xs font-semibold">
                  {removeBackground && bgRemovalStatus === 'processing' ? (
                    <Loader2 size={15} className="text-white animate-spin" />
                  ) : (
                    <Eraser size={15} className={removeBackground ? 'text-white' : 'text-zinc-400'} />
                  )}
                  <span>Remover fundo da foto</span>
                </span>
                <span
                  className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center ${
                    removeBackground ? 'bg-white justify-end' : 'bg-zinc-700 justify-start'
                  }`}
                >
                  <span
                    className={`w-4.5 h-4.5 rounded-full transition-colors ${
                      removeBackground ? 'bg-[#09090B]' : 'bg-zinc-200'
                    }`}
                  />
                </span>
              </button>

              {removeBackground && bgRemovalStatus === 'processing' && (
                <div className="rounded-xl bg-[#09090B] border border-white/[0.10] px-3.5 py-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-zinc-200 font-medium truncate">
                      {bgRemovalStage || 'Removendo fundo da foto...'}
                    </span>
                    <span className="font-mono text-zinc-300 tabular-nums shrink-0">
                      {bgRemovalProgress}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-white rounded-full transition-all duration-200"
                      style={{ width: `${Math.max(8, bgRemovalProgress)}%` }}
                    />
                  </div>
                </div>
              )}

              {removeBackground && processedPhoto && bgRemovalStatus === 'done' && (
                <p className="text-[11px] text-zinc-400 px-1">
                  Fundo removido · Aparelho isolado mantendo a foto original
                </p>
              )}
            </div>

            {/* Atalho opcional do estoque */}
            {availableProducts.length > 0 && (
              <select
                value={selectedProductId}
                onChange={(e) => handleSelectStockProduct(e.target.value)}
                aria-label="Puxar produto do estoque"
                className="h-10 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-xs text-zinc-200 outline-none transition-colors [color-scheme:dark]"
              >
                <option value="">Puxar modelo e preço do estoque (opcional)...</option>
                {availableProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.color ? ` (${p.color})` : ''} — {money(p.sale)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="border-t border-white/[0.08]" />

          {/* b) Modelo do Aparelho */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ad-model-name" className="text-xs font-medium text-zinc-300">
              Modelo do Aparelho
            </label>
            <input
              id="ad-model-name"
              type="text"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="Ex: iPhone 14 Pro Max 256GB"
              className="h-11 w-full bg-[#09090B] border border-white/[0.10] focus:border-white/30 rounded-xl px-3.5 text-sm font-medium text-white placeholder:text-zinc-500 outline-none transition-colors"
            />
          </div>

          {/* c) Valor à Vista (R$) em destaque principal */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ad-cash-price" className="text-xs font-medium text-zinc-300">
              Valor à Vista (R$)
            </label>
            <input
              id="ad-cash-price"
              type="number"
              min="0"
              step="0.01"
              value={cashPrice || ''}
              onChange={(e) => setCashPrice(Math.max(0, Number(e.target.value) || 0))}
              placeholder="0,00"
              className="h-12 w-full bg-[#09090B] border border-white/[0.14] focus:border-white/40 rounded-xl px-4 text-lg font-bold text-white placeholder:text-zinc-500 outline-none transition-colors tabular-nums"
            />
          </div>

          {/* d) Formas de pagamento aceitas (independentes e opcionais) */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-zinc-300">
              Formas de pagamento aceitas (opcional)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={acceptsCrediario}
                onClick={() => setAcceptsCrediario((prev) => !prev)}
                className={`h-11 px-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  acceptsCrediario
                    ? 'bg-white/[0.08] border-white/[0.25] text-white'
                    : 'bg-[#09090B] border-white/[0.10] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                    acceptsCrediario
                      ? 'bg-white border-white text-[#09090B]'
                      : 'border-zinc-600 bg-transparent'
                  }`}
                >
                  {acceptsCrediario && <Check size={12} strokeWidth={3} />}
                </span>
                <span className="truncate">Crediário da Loja</span>
              </button>

              <button
                type="button"
                role="checkbox"
                aria-checked={acceptsCreditCard}
                onClick={() => setAcceptsCreditCard((prev) => !prev)}
                className={`h-11 px-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  acceptsCreditCard
                    ? 'bg-white/[0.08] border-white/[0.25] text-white'
                    : 'bg-[#09090B] border-white/[0.10] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                    acceptsCreditCard
                      ? 'bg-white border-white text-[#09090B]'
                      : 'border-zinc-600 bg-transparent'
                  }`}
                >
                  {acceptsCreditCard && <Check size={12} strokeWidth={3} />}
                </span>
                <span className="truncate">Cartão de Crédito</span>
              </button>
            </div>
          </div>

          {/* Ajuste manual recolhido (somente se o usuário quiser ajustar manualmente) */}
          <div className="pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowManualAdjust((prev) => !prev)}
              aria-expanded={showManualAdjust}
              className="w-full h-9 px-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-white flex items-center justify-between transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal size={13} />
                <span>Ajuste manual</span>
              </span>
              <ChevronDown
                size={14}
                className={`transition-transform duration-150 ${showManualAdjust ? 'rotate-180' : ''}`}
              />
            </button>

            {showManualAdjust && (
              <div className="mt-3 pt-3 border-t border-white/[0.06] flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-400">
                    Escala e posição sobre o enquadramento automático
                  </span>
                  {hasManualOffset && (
                    <button
                      type="button"
                      onClick={resetManualAdjust}
                      className="h-7 px-2 rounded-md bg-white/[0.05] hover:bg-white/[0.10] text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw size={11} />
                      <span>Resetar</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="ad-manual-zoom" className="text-zinc-300">
                      Zoom
                    </label>
                    <span className="font-mono text-zinc-400 tabular-nums">
                      {Math.round(manualZoom * 100)}%
                    </span>
                  </div>
                  <input
                    id="ad-manual-zoom"
                    type="range"
                    min={0.75}
                    max={1.8}
                    step={0.05}
                    value={manualZoom}
                    disabled={!processedPhoto}
                    onChange={(e) => setManualZoom(Number(e.target.value))}
                    className="w-full accent-white cursor-pointer disabled:opacity-40"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="ad-manual-x" className="text-zinc-300">
                        Horizontal
                      </label>
                      <span className="font-mono text-zinc-400 tabular-nums">
                        {manualOffsetX > 0 ? `+${manualOffsetX}%` : `${manualOffsetX}%`}
                      </span>
                    </div>
                    <input
                      id="ad-manual-x"
                      type="range"
                      min={-40}
                      max={40}
                      step={1}
                      value={manualOffsetX}
                      disabled={!processedPhoto}
                      onChange={(e) => setManualOffsetX(Number(e.target.value))}
                      className="w-full accent-white cursor-pointer disabled:opacity-40"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="ad-manual-y" className="text-zinc-300">
                        Vertical
                      </label>
                      <span className="font-mono text-zinc-400 tabular-nums">
                        {manualOffsetY > 0 ? `+${manualOffsetY}%` : `${manualOffsetY}%`}
                      </span>
                    </div>
                    <input
                      id="ad-manual-y"
                      type="range"
                      min={-40}
                      max={40}
                      step={1}
                      value={manualOffsetY}
                      disabled={!processedPhoto}
                      onChange={(e) => setManualOffsetY(Number(e.target.value))}
                      className="w-full accent-white cursor-pointer disabled:opacity-40"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Coluna Direita: Prévia Limpa 9:16 e Exportação */}
        <div className="xl:col-span-7 bg-[#121215] border border-white/[0.12] rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-white/[0.08]">
            <div>
              <h2 className="text-sm font-bold text-white">Prévia da Arte 9:16</h2>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                {processedPhoto
                  ? removeBackground
                    ? bgRemovalStatus === 'processing'
                      ? `Removendo fundo da imagem (${bgRemovalProgress}%)...`
                      : 'Fundo removido · Aparelho real isolado sobre a vitrine Nexus'
                    : 'Foto original com enquadramento automático e vinheta suave'
                  : 'Clique na prévia para anexar a foto real do aparelho'}
              </p>
            </div>
            <span className="text-[11px] text-zinc-400 tabular-nums">
              PNG 1080×1920
            </span>
          </div>

          <div className="flex justify-center">
            <div className="w-full max-w-[380px] aspect-[9/16] rounded-2xl overflow-hidden border border-white/[0.14] bg-[#09090B] shadow-2xl relative">
              <canvas
                ref={previewCanvasRef}
                width={AD_CANVAS_WIDTH}
                height={AD_CANVAS_HEIGHT}
                onClick={() => {
                  if (!processedPhoto) {
                    fileInputRef.current?.click();
                  }
                }}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                className={`w-full h-full block touch-none ${
                  processedPhoto ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                }`}
              />

              {removeBackground && bgRemovalStatus === 'processing' && (
                <div className="absolute inset-x-3 bottom-3 rounded-xl bg-[#09090B]/90 backdrop-blur-md border border-white/[0.14] px-3.5 py-2.5 flex items-center gap-2.5 pointer-events-none">
                  <Loader2 size={15} className="text-white animate-spin shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-100 font-semibold truncate">
                        {bgRemovalStage || 'Removendo fundo...'}
                      </span>
                      <span className="font-mono text-zinc-300 tabular-nums shrink-0">
                        {bgRemovalProgress}%
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <button
              type="button"
              disabled={isExporting || isBusyWithCutout}
              onClick={handleDownloadPNG}
              className="h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download size={15} />
              <span>{isExporting ? 'Gerando...' : 'Baixar Arte 9:16'}</span>
            </button>

            <button
              type="button"
              disabled={isExporting || isBusyWithCutout}
              onClick={handleShareImage}
              className="h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Share2 size={15} />
              <span>Compartilhar</span>
            </button>

            <button
              type="button"
              disabled={isExporting || isBusyWithCutout}
              onClick={handleCopyImage}
              className="h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-zinc-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {copiedImage ? <Check size={15} strokeWidth={2.5} /> : <Copy size={15} />}
              <span>{copiedImage ? 'Imagem Copiada' : 'Copiar Imagem'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
