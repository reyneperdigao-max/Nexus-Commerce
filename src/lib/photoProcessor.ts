export interface NormalizedBounds {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
  centerX: number; // 0..1
  centerY: number; // 0..1
}

export interface ProcessedProductPhoto {
  originalImg: HTMLImageElement;
  cutoutCanvas: HTMLCanvasElement | null;
  subjectBounds: NormalizedBounds;
  cutoutBounds: NormalizedBounds;
  hasExistingAlpha: boolean;
  isNeuralCutout?: boolean;
}

const DEFAULT_BOUNDS: NormalizedBounds = {
  x: 0.08,
  y: 0.08,
  width: 0.84,
  height: 0.84,
  centerX: 0.5,
  centerY: 0.5,
};

function rgbDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Perceptually weighted Euclidean distance
  return Math.sqrt(0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db);
}

function computeTightBoundsFromAlpha(
  alphaData: Uint8ClampedArray,
  w: number,
  h: number,
  threshold = 24
): NormalizedBounds {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      if (alphaData[rowOffset + x] > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return DEFAULT_BOUNDS;
  }

  const x = minX / w;
  const y = minY / h;
  const width = Math.max(0.05, (maxX - minX + 1) / w);
  const height = Math.max(0.05, (maxY - minY + 1) / h);
  return {
    x,
    y,
    width,
    height,
    centerX: x + width / 2,
    centerY: y + height / 2,
  };
}

/**
 * Analyzes a real product photo in-browser, detects its foreground subject bounds
 * for smart auto-framing, and builds a clean transparent cutout canvas preserving
 * 100% of the real phone's pixels, colors, and reflections.
 */
export function processRealProductPhoto(img: HTMLImageElement): ProcessedProductPhoto {
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);

  // Downscale for fast mask computation (~320px max side, < 40ms)
  const maxWorkDim = 320;
  const scale = Math.min(1, maxWorkDim / Math.max(srcW, srcH));
  const w = Math.max(24, Math.round(srcW * scale));
  const h = Math.max(24, Math.round(srcH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) {
    return {
      originalImg: img,
      cutoutCanvas: null,
      subjectBounds: DEFAULT_BOUNDS,
      cutoutBounds: DEFAULT_BOUNDS,
      hasExistingAlpha: false,
    };
  }

  workCtx.drawImage(img, 0, 0, w, h);
  const imgData = workCtx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;

  // 1. Check if image already has transparent background
  let borderTransparentCount = 0;
  let borderTotalCount = 0;
  const existingAlpha = new Uint8ClampedArray(total);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const a = data[idx * 4 + 3];
      existingAlpha[idx] = a;
      if (x <= 2 || x >= w - 3 || y <= 2 || y >= h - 3) {
        borderTotalCount++;
        if (a < 235) borderTransparentCount++;
      }
    }
  }

  if (borderTotalCount > 0 && borderTransparentCount / borderTotalCount > 0.12) {
    const tightBounds = computeTightBoundsFromAlpha(existingAlpha, w, h, 24);
    const cutoutCanvas = document.createElement('canvas');
    const outScale = Math.min(1, 1600 / Math.max(srcW, srcH));
    cutoutCanvas.width = Math.max(1, Math.round(srcW * outScale));
    cutoutCanvas.height = Math.max(1, Math.round(srcH * outScale));
    const outCtx = cutoutCanvas.getContext('2d');
    if (outCtx) {
      outCtx.drawImage(img, 0, 0, cutoutCanvas.width, cutoutCanvas.height);
    }
    return {
      originalImg: img,
      cutoutCanvas,
      subjectBounds: tightBounds,
      cutoutBounds: tightBounds,
      hasExistingAlpha: true,
    };
  }

  // 2. Compute luminance & Sobel edge magnitude for barrier-aware segmentation
  const luma = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    luma[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
  }

  const edgeMag = new Float32Array(total);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -luma[(y - 1) * w + (x - 1)] +
        luma[(y - 1) * w + (x + 1)] -
        2 * luma[y * w + (x - 1)] +
        2 * luma[y * w + (x + 1)] -
        luma[(y + 1) * w + (x - 1)] +
        luma[(y + 1) * w + (x + 1)];
      const gy =
        -luma[(y - 1) * w + (x - 1)] -
        2 * luma[(y - 1) * w + x] -
        luma[(y - 1) * w + (x + 1)] +
        luma[(y + 1) * w + (x - 1)] +
        2 * luma[(y + 1) * w + x] +
        luma[(y + 1) * w + (x + 1)];
      edgeMag[idx] = Math.min(255, Math.sqrt(gx * gx + gy * gy) * 0.35);
    }
  }

  // 3. Collect representative border background palette (quantized samples along 4 borders)
  const borderSamples: Array<[number, number, number]> = [];
  const sampleStep = Math.max(2, Math.floor(Math.min(w, h) / 48));
  const addBorderSample = (x: number, y: number) => {
    const o = (y * w + x) * 4;
    borderSamples.push([data[o], data[o + 1], data[o + 2]]);
  };
  for (let x = 0; x < w; x += sampleStep) {
    addBorderSample(x, 1);
    addBorderSample(x, Math.min(h - 2, 4));
    addBorderSample(x, h - 2);
    addBorderSample(x, Math.max(1, h - 5));
  }
  for (let y = 0; y < h; y += sampleStep) {
    addBorderSample(1, y);
    addBorderSample(Math.min(w - 2, 4), y);
    addBorderSample(w - 2, y);
    addBorderSample(Math.max(1, w - 5), y);
  }

  // Compute global border median color as primary reference
  const rs = borderSamples.map((s) => s[0]).sort((a, b) => a - b);
  const gs = borderSamples.map((s) => s[1]).sort((a, b) => a - b);
  const bs = borderSamples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(borderSamples.length / 2);
  const bgMedian: [number, number, number] = [rs[mid] ?? 128, gs[mid] ?? 128, bs[mid] ?? 128];

  // Reduce border samples into up to 16 distinct color centroids for fast lookup
  const bgClusters: Array<[number, number, number]> = [bgMedian];
  for (const s of borderSamples) {
    let near = false;
    for (const c of bgClusters) {
      if (rgbDistance(s[0], s[1], s[2], c[0], c[1], c[2]) < 18) {
        near = true;
        break;
      }
    }
    if (!near && bgClusters.length < 16) {
      bgClusters.push(s);
    }
  }

  const minDistToBgClusters = (r: number, g: number, b: number): number => {
    let best = 999;
    for (let k = 0; k < bgClusters.length; k++) {
      const c = bgClusters[k];
      const d = rgbDistance(r, g, b, c[0], c[1], c[2]);
      if (d < best) best = d;
    }
    return best;
  };

  // 4. Geodesic border-connected flood propagation (0 = edge background, higher = foreground)
  // Uses bucketed queue (costs 0..255) for fast O(N) geodesic barrier propagation
  const geoCost = new Float32Array(total);
  geoCost.fill(1e6);
  const visited = new Uint8Array(total);

  const NUM_BUCKETS = 512;
  const buckets: number[][] = Array.from({ length: NUM_BUCKETS }, () => []);

  const pushQueue = (idx: number, cost: number) => {
    const b = Math.max(0, Math.min(NUM_BUCKETS - 1, Math.floor(cost * 2)));
    buckets[b].push(idx);
  };

  // Seed perimeter pixels
  for (let x = 0; x < w; x++) {
    const top = x;
    const bot = (h - 1) * w + x;
    geoCost[top] = 0;
    geoCost[bot] = 0;
    pushQueue(top, 0);
    pushQueue(bot, 0);
  }
  for (let y = 1; y < h - 1; y++) {
    const left = y * w;
    const right = y * w + (w - 1);
    geoCost[left] = 0;
    geoCost[right] = 0;
    pushQueue(left, 0);
    pushQueue(right, 0);
  }

  const dx = [-1, 1, 0, 0];
  const dy = [0, 0, -1, 1];

  for (let b = 0; b < NUM_BUCKETS; b++) {
    const bucket = buckets[b];
    for (let qi = 0; qi < bucket.length; qi++) {
      const idx = bucket[qi];
      if (visited[idx]) continue;
      visited[idx] = 1;

      const curCost = geoCost[idx];
      if (curCost > 240) continue;

      const cx = idx % w;
      const cy = (idx / w) | 0;
      const co = idx * 4;
      const cr = data[co];
      const cg = data[co + 1];
      const cb = data[co + 2];

      for (let dir = 0; dir < 4; dir++) {
        const nx = cx + dx[dir];
        const ny = cy + dy[dir];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const nIdx = ny * w + nx;
        if (visited[nIdx]) continue;

        const no = nIdx * 4;
        const nr = data[no];
        const ng = data[no + 1];
        const nb = data[no + 2];

        const stepDiff = rgbDistance(cr, cg, cb, nr, ng, nb);
        const bgDiff = minDistToBgClusters(nr, ng, nb);
        const edgeBarrier = edgeMag[nIdx];

        // Strong edge + color shift from border background raises barrier sharply
        const increment = stepDiff * 0.42 + edgeBarrier * 0.36 + Math.max(0, bgDiff - 14) * 0.24;
        const nextCost = curCost + increment;

        if (nextCost < geoCost[nIdx]) {
          geoCost[nIdx] = nextCost;
          pushQueue(nIdx, nextCost);
        }
      }
    }
  }

  // 5. Threshold geodesic map into initial foreground mask (1 = foreground, 0 = background)
  // Calibrated threshold: center pixels also get slight protection from accidental erosion
  const fgMask = new Uint8Array(total);
  for (let y = 0; y < h; y++) {
    const ny = (y / h - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      const nx = (x / w - 0.5) * 2;
      const idx = y * w + x;
      const radialDist = Math.sqrt(nx * nx + ny * ny);
      const o = idx * 4;
      const bgDiff = minDistToBgClusters(data[o], data[o + 1], data[o + 2]);
      const cost = geoCost[idx];

      // Pixels strongly disconnected from border OR clearly distinct in center region stay foreground
      const threshold = radialDist < 0.55 ? 24 : 30;
      if (cost > threshold || (radialDist < 0.48 && bgDiff > 32 && cost > 16)) {
        fgMask[idx] = 1;
      }
    }
  }

  // 6. Keep only border-disconnected foreground + fill enclosed interior holes (glass glare/reflections)
  const bgReachable = new Uint8Array(total);
  const floodStack: number[] = [];
  for (let x = 0; x < w; x++) {
    if (!fgMask[x]) {
      bgReachable[x] = 1;
      floodStack.push(x);
    }
    const bot = (h - 1) * w + x;
    if (!fgMask[bot]) {
      bgReachable[bot] = 1;
      floodStack.push(bot);
    }
  }
  for (let y = 1; y < h - 1; y++) {
    const left = y * w;
    if (!fgMask[left]) {
      bgReachable[left] = 1;
      floodStack.push(left);
    }
    const right = y * w + (w - 1);
    if (!fgMask[right]) {
      bgReachable[right] = 1;
      floodStack.push(right);
    }
  }

  while (floodStack.length > 0) {
    const idx = floodStack.pop()!;
    const cx = idx % w;
    const cy = (idx / w) | 0;
    for (let dir = 0; dir < 4; dir++) {
      const nx = cx + dx[dir];
      const ny = cy + dy[dir];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (!bgReachable[nIdx] && !fgMask[nIdx]) {
        bgReachable[nIdx] = 1;
        floodStack.push(nIdx);
      }
    }
  }

  // Everything not reachable from border is solid foreground (fills interior holes automatically)
  for (let i = 0; i < total; i++) {
    fgMask[i] = bgReachable[i] ? 0 : 1;
  }

  // 7. Keep largest / central connected foreground component to discard stray specks
  const compIds = new Int32Array(total);
  let compCounter = 0;
  let bestCompId = 0;
  let bestCompScore = -1;
  const bfsQueue: number[] = [];

  for (let i = 0; i < total; i++) {
    if (fgMask[i] === 1 && compIds[i] === 0) {
      compCounter++;
      let count = 0;
      let sumCenterBonus = 0;
      compIds[i] = compCounter;
      bfsQueue.length = 0;
      bfsQueue.push(i);
      let head = 0;
      while (head < bfsQueue.length) {
        const cur = bfsQueue[head++];
        count++;
        const cx = (cur % w) / w - 0.5;
        const cy = ((cur / w) | 0) / h - 0.5;
        sumCenterBonus += Math.max(0.1, 1 - Math.sqrt(cx * cx + cy * cy));
        const px = cur % w;
        const py = (cur / w) | 0;
        for (let dir = 0; dir < 4; dir++) {
          const nx = px + dx[dir];
          const ny = py + dy[dir];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const nIdx = ny * w + nx;
          if (fgMask[nIdx] === 1 && compIds[nIdx] === 0) {
            compIds[nIdx] = compCounter;
            bfsQueue.push(nIdx);
          }
        }
      }
      const score = count * 0.4 + sumCenterBonus;
      if (score > bestCompScore) {
        bestCompScore = score;
        bestCompId = compCounter;
      }
    }
  }

  // Fallback if foreground area is tiny (< 4% of image) -> use central region softly
  let fgCount = 0;
  if (bestCompId > 0) {
    for (let i = 0; i < total; i++) {
      fgMask[i] = compIds[i] === bestCompId ? 1 : 0;
      if (fgMask[i]) fgCount++;
    }
  }

  if (fgCount < total * 0.04 || fgCount > total * 0.96) {
    // Photo fills almost entire frame or background is extremely complex:
    // Use safe central bounds for smart auto-framing and keep gentle cutout mask
    const fallbackBounds: NormalizedBounds = {
      x: 0.04,
      y: 0.04,
      width: 0.92,
      height: 0.92,
      centerX: 0.5,
      centerY: 0.5,
    };
    return {
      originalImg: img,
      cutoutCanvas: buildSoftCenterCutoutCanvas(img, srcW, srcH),
      subjectBounds: fallbackBounds,
      cutoutBounds: fallbackBounds,
      hasExistingAlpha: false,
    };
  }

  // 8. Build smooth feathered alpha mask (3x3 box blur passes for anti-aliased edge)
  let alphaFloat = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    alphaFloat[i] = fgMask[i] * 255;
  }
  const blurred = new Float32Array(total);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const sum =
          alphaFloat[idx - w - 1] +
          alphaFloat[idx - w] +
          alphaFloat[idx - w + 1] +
          alphaFloat[idx - 1] +
          alphaFloat[idx] * 2 +
          alphaFloat[idx + 1] +
          alphaFloat[idx + w - 1] +
          alphaFloat[idx + w] +
          alphaFloat[idx + w + 1];
        blurred[idx] = sum / 10;
      }
    }
    alphaFloat.set(blurred);
  }

  // Slight contrast S-curve on edge alpha so interior remains 100% opaque and outer halo vanishes cleanly
  const alphaBytes = new Uint8ClampedArray(total);
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const maskCtx = maskCanvas.getContext('2d');
  if (maskCtx) {
    const maskImgData = maskCtx.createImageData(w, h);
    for (let i = 0; i < total; i++) {
      const normalized = alphaFloat[i] / 255;
      const sharpened =
        normalized <= 0.18
          ? 0
          : normalized >= 0.72
            ? 255
            : Math.round(((normalized - 0.18) / (0.72 - 0.18)) * 255);
      alphaBytes[i] = sharpened;
      const o = i * 4;
      maskImgData.data[o] = 255;
      maskImgData.data[o + 1] = 255;
      maskImgData.data[o + 2] = 255;
      maskImgData.data[o + 3] = sharpened;
    }
    maskCtx.putImageData(maskImgData, 0, 0);
  }

  const tightBounds = computeTightBoundsFromAlpha(alphaBytes, w, h, 32);

  // 9. Composite full-resolution original RGB pixels with smoothed alpha mask
  const outScale = Math.min(1, 1600 / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * outScale));
  const outH = Math.max(1, Math.round(srcH * outScale));
  const cutoutCanvas = document.createElement('canvas');
  cutoutCanvas.width = outW;
  cutoutCanvas.height = outH;
  const outCtx = cutoutCanvas.getContext('2d');
  if (outCtx) {
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(img, 0, 0, outW, outH);
    outCtx.globalCompositeOperation = 'destination-in';
    outCtx.drawImage(maskCanvas, 0, 0, outW, outH);
    outCtx.globalCompositeOperation = 'source-over';
  }

  return {
    originalImg: img,
    cutoutCanvas,
    subjectBounds: tightBounds,
    cutoutBounds: tightBounds,
    hasExistingAlpha: false,
  };
}

function buildSoftCenterCutoutCanvas(
  img: HTMLImageElement,
  srcW: number,
  srcH: number
): HTMLCanvasElement {
  const outScale = Math.min(1, 1600 / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * outScale));
  const outH = Math.max(1, Math.round(srcH * outScale));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, outW, outH);
  ctx.globalCompositeOperation = 'destination-in';
  const grad = ctx.createRadialGradient(
    outW / 2,
    outH / 2,
    Math.min(outW, outH) * 0.25,
    outW / 2,
    outH / 2,
    Math.max(outW, outH) * 0.56
  );
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.78, 'rgba(255,255,255,0.96)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, outW, outH);
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

async function normalizeImageForRemoval(
  originalImg: HTMLImageElement,
  fallbackSource: string | Blob
): Promise<string | Blob> {
  const srcW = Math.max(1, originalImg.naturalWidth || originalImg.width);
  const srcH = Math.max(1, originalImg.naturalHeight || originalImg.height);
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return fallbackSource;

  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(originalImg, 0, 0, targetW, targetH);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95);
    });
    return blob || fallbackSource;
  } catch {
    return fallbackSource;
  }
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Falha ao decodificar recorte transparente.'));
    };
    img.src = objectUrl;
  });
}

function measureCutoutAlphaBounds(cutoutImg: HTMLImageElement): NormalizedBounds {
  const srcW = Math.max(1, cutoutImg.naturalWidth || cutoutImg.width);
  const srcH = Math.max(1, cutoutImg.naturalHeight || cutoutImg.height);
  const scanScale = Math.min(1, 360 / Math.max(srcW, srcH));
  const w = Math.max(16, Math.round(srcW * scanScale));
  const h = Math.max(16, Math.round(srcH * scanScale));

  const scanCanvas = document.createElement('canvas');
  scanCanvas.width = w;
  scanCanvas.height = h;
  const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
  if (!scanCtx) return DEFAULT_BOUNDS;

  scanCtx.drawImage(cutoutImg, 0, 0, w, h);
  const imgData = scanCtx.getImageData(0, 0, w, h).data;
  const alphaBytes = new Uint8ClampedArray(w * h);
  let opaqueCount = 0;

  for (let i = 0; i < w * h; i++) {
    const a = imgData[i * 4 + 3];
    alphaBytes[i] = a;
    if (a > 24) opaqueCount++;
  }

  if (opaqueCount < w * h * 0.015) {
    return DEFAULT_BOUNDS;
  }

  return computeTightBoundsFromAlpha(alphaBytes, w, h, 24);
}

/**
 * Isolates the real foreground device using in-browser neural matting (@imgly/background-removal),
 * preserving 100% of the real device pixels while cleanly removing hands, tables, and complex scenes.
 */
export async function removeBackgroundWithModel(
  source: string | Blob,
  originalImg: HTMLImageElement,
  onProgress?: (progressPct: number, stageLabel: string) => void
): Promise<{ cutoutCanvas: HTMLCanvasElement; cutoutBounds: NormalizedBounds }> {
  onProgress?.(5, 'Preparando imagem...');

  const normalizedInput = await normalizeImageForRemoval(originalImg, source);
  const { removeBackground } = await import('@imgly/background-removal');

  let highestPct = 10;
  onProgress?.(highestPct, 'Carregando motor de recorte...');

  const cutoutBlob = await removeBackground(normalizedInput, {
    model: 'isnet_quint8',
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key: string, current: number, total: number) => {
      if (!onProgress) return;
      const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : 0;
      const isCompute = key.startsWith('compute');
      const mapped = isCompute
        ? Math.round(70 + ratio * 25)
        : Math.round(10 + ratio * 60);
      highestPct = Math.max(highestPct, mapped);
      const stageLabel = isCompute
        ? 'Removendo fundo e isolando aparelho...'
        : 'Carregando modelo de recorte...';
      onProgress(highestPct, stageLabel);
    },
  });

  onProgress?.(96, 'Finalizando recorte de alta nitidez...');
  const cutoutImg = await loadImageFromBlob(cutoutBlob);

  const srcW = Math.max(1, cutoutImg.naturalWidth || cutoutImg.width);
  const srcH = Math.max(1, cutoutImg.naturalHeight || cutoutImg.height);
  const outScale = Math.min(1, 1600 / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * outScale));
  const outH = Math.max(1, Math.round(srcH * outScale));

  const cutoutCanvas = document.createElement('canvas');
  cutoutCanvas.width = outW;
  cutoutCanvas.height = outH;
  const outCtx = cutoutCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Contexto de canvas indisponível para recorte.');
  }

  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(cutoutImg, 0, 0, outW, outH);

  const cutoutBounds = measureCutoutAlphaBounds(cutoutImg);
  onProgress?.(100, 'Fundo removido');

  return { cutoutCanvas, cutoutBounds };
}
