import { ProcessedProductPhoto } from './photoProcessor';

export interface AdPosterData {
  modelName: string;
  cashPrice: number;
  acceptsCrediario: boolean;
  acceptsCreditCard: boolean;
  removeBackground: boolean;
  manualZoom: number; // 0.75 .. 1.8 (1 = smart auto-fit)
  manualOffsetX: number; // -40 .. +40 (%)
  manualOffsetY: number; // -40 .. +40 (%)
}

export const AD_CANVAS_WIDTH = 1080;
export const AD_CANVAS_HEIGHT = 1920;

export function formatBRL(val: number): string {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(num);
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTrackedTextCentered(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  trackingPx: number
) {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, w) => acc + w, 0) + trackingPx * Math.max(0, chars.length - 1);
  let curX = cx - totalWidth / 2;
  ctx.textAlign = 'left';
  chars.forEach((ch, idx) => {
    ctx.fillText(ch, curX, y);
    curX += widths[idx] + trackingPx;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        lines.push(word);
        currentLine = '';
      }
      if (lines.length === maxLines) {
        break;
      }
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine);
  }

  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last.length > 3 && ctx.measureText(`${last}...`).width > maxWidth && words.length > 1) {
      last = last.slice(0, -1);
    }
    if (ctx.measureText(last).width > maxWidth) {
      while (last.length > 3 && ctx.measureText(`${last}...`).width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[maxLines - 1] = `${last}...`;
    }
  }

  return lines;
}

/**
 * Draws the official Nexus Commerce emblem (double hexagon with NC, NEXUS in white highlight, COMMERCE below)
 * crisply in vector with zero distortion.
 */
function drawOfficialNexusLogo(ctx: CanvasRenderingContext2D, cx: number, topY: number) {
  const hexCx = cx;
  const hexCy = topY + 60;
  const outerR = 54;
  const innerR = 43;

  const traceHex = (radius: number) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const rad = ((-90 + i * 60) * Math.PI) / 180;
      const px = hexCx + radius * Math.cos(rad);
      const py = hexCy + radius * Math.sin(rad);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  const bgGrad = ctx.createRadialGradient(hexCx - 14, hexCy - 18, 4, hexCx, hexCy, outerR);
  bgGrad.addColorStop(0, '#1B1F27');
  bgGrad.addColorStop(0.6, '#0B0D11');
  bgGrad.addColorStop(1, '#050507');

  ctx.save();
  ctx.shadowColor = 'rgba(255, 255, 255, 0.08)';
  ctx.shadowBlur = 18;
  traceHex(outerR);
  ctx.fillStyle = bgGrad;
  ctx.fill();
  ctx.restore();

  const silverGrad = ctx.createLinearGradient(
    hexCx - outerR,
    hexCy - outerR,
    hexCx + outerR,
    hexCy + outerR
  );
  silverGrad.addColorStop(0, '#FFFFFF');
  silverGrad.addColorStop(0.5, '#E4E4E7');
  silverGrad.addColorStop(1, '#A1A1AA');

  traceHex(outerR);
  ctx.strokeStyle = silverGrad;
  ctx.lineWidth = 5.2;
  ctx.lineJoin = 'miter';
  ctx.stroke();

  traceHex(innerR);
  ctx.strokeStyle = 'rgba(228, 228, 231, 0.55)';
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'miter';
  ctx.stroke();

  ctx.font = '800 40px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NC', hexCx, hexCy + 2);

  ctx.font = '800 44px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'alphabetic';
  drawTrackedTextCentered(ctx, 'NEXUS', cx, hexCy + outerR + 48, 8);

  ctx.font = '500 18px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#D4D4D8';
  drawTrackedTextCentered(ctx, 'COMMERCE', cx, hexCy + outerR + 75, 10);
}

function drawPaymentBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string
) {
  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(228, 228, 231, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = '600 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#F4F4F5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

/**
 * Renders a minimalist, executive 1080x1920 (9:16) vitrine poster for Nexus Commerce:
 * - Top: Official Nexus Commerce logo
 * - Center: Real device photo (either isolated cleanly over dark studio backdrop or auto-framed with soft vignette)
 * - Base: Model name, prominent Cash Price, and optional silver/white payment badges
 */
export function renderAdPosterToCanvas(
  canvas: HTMLCanvasElement,
  data: AdPosterData,
  processedPhoto: ProcessedProductPhoto | null
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (canvas.width !== AD_CANVAS_WIDTH) canvas.width = AD_CANVAS_WIDTH;
  if (canvas.height !== AD_CANVAS_HEIGHT) canvas.height = AD_CANVAS_HEIGHT;

  const W = AD_CANVAS_WIDTH;
  const H = AD_CANVAS_HEIGHT;

  // 1. Sober Obsidian Canvas (#09090B -> #121215 studio depth)
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, W, H);

  // Subtle top-to-center studio ambient spotlight behind the device
  const centerGlow = ctx.createRadialGradient(W / 2, 780, 30, W / 2, 780, 620);
  centerGlow.addColorStop(0, 'rgba(255, 255, 255, 0.075)');
  centerGlow.addColorStop(0.42, 'rgba(24, 24, 27, 0.55)');
  centerGlow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, W, H);

  // Clean outer architectural hairline
  traceRoundedRect(ctx, 42, 42, W - 84, H - 84, 36);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 2. Official Nexus Commerce Logo (Top)
  drawOfficialNexusLogo(ctx, W / 2, 88);

  const topDivider = ctx.createLinearGradient(140, 0, W - 140, 0);
  topDivider.addColorStop(0, 'rgba(255, 255, 255, 0)');
  topDivider.addColorStop(0.5, 'rgba(228, 228, 231, 0.18)');
  topDivider.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.strokeStyle = topDivider;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(140, 310);
  ctx.lineTo(W - 140, 310);
  ctx.stroke();

  // 3. Center Stage — Real Device Photo (Cutout or Smart Auto-Framed Original)
  const stageCenterX = W / 2;
  const stageCenterY = 790;
  const stageMaxW = 860;
  const stageMaxH = 840;

  if (processedPhoto && processedPhoto.originalImg.naturalWidth > 0) {
    const manualZoom = Math.max(0.7, Math.min(1.85, data.manualZoom || 1));
    const panX = ((data.manualOffsetX || 0) / 100) * stageMaxW;
    const panY = ((data.manualOffsetY || 0) / 100) * stageMaxH;

    if (data.removeBackground && processedPhoto.cutoutCanvas) {
      // Isolated real phone floating directly over #09090B/#121215 with realistic shadow
      const src = processedPhoto.cutoutCanvas;
      const bounds = processedPhoto.cutoutBounds;
      const subjW = Math.max(1, bounds.width * src.width);
      const subjH = Math.max(1, bounds.height * src.height);

      const autoScale = Math.min(760 / subjW, 790 / subjH);
      const scale = autoScale * manualZoom;

      const drawW = src.width * scale;
      const drawH = src.height * scale;
      const subjCenterPxX = bounds.centerX * drawW;
      const subjCenterPxY = bounds.centerY * drawH;

      const drawX = stageCenterX - subjCenterPxX + panX;
      const drawY = stageCenterY - subjCenterPxY + panY;

      const renderedSubjW = subjW * scale;
      const renderedSubjBottomY = drawY + (bounds.y + bounds.height) * drawH;

      // Ground studio contact shadow under isolated device
      ctx.save();
      const shadowY = Math.min(1235, renderedSubjBottomY + 14);
      const shadowRx = Math.max(140, Math.min(340, renderedSubjW * 0.56));
      const groundGrad = ctx.createRadialGradient(
        stageCenterX + panX,
        shadowY,
        4,
        stageCenterX + panX,
        shadowY,
        shadowRx
      );
      groundGrad.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
      groundGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
      groundGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.save();
      ctx.translate(stageCenterX + panX, shadowY);
      ctx.scale(1, 0.24);
      ctx.beginPath();
      ctx.arc(0, 0, shadowRx, 0, Math.PI * 2);
      ctx.fillStyle = groundGrad;
      ctx.fill();
      ctx.restore();

      // Subtle rim ambient light + soft realistic silhouette shadow
      ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
      ctx.shadowBlur = 46;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 22;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, drawX, drawY, drawW, drawH);
      ctx.restore();
    } else {
      // Original photo preserved intact inside rounded frame with smart auto-centering & soft vignette
      const img = processedPhoto.originalImg;
      const imgW = img.naturalWidth;
      const imgH = img.naturalHeight;
      const bounds = processedPhoto.subjectBounds;

      const boxW = 860;
      const boxH = 820;
      const boxX = (W - boxW) / 2;
      const boxY = stageCenterY - boxH / 2;
      const boxR = 36;

      // Smart scale: fit comfortably around detected subject while filling rounded frame cleanly
      const coverScale = Math.max(boxW / imgW, boxH / imgH);
      const subjScaleFit = Math.min(
        (boxW * 0.84) / Math.max(1, bounds.width * imgW),
        (boxH * 0.84) / Math.max(1, bounds.height * imgH)
      );
      const autoScale = Math.max(coverScale, Math.min(coverScale * 1.45, subjScaleFit));
      const finalScale = autoScale * manualZoom;

      const drawW = imgW * finalScale;
      const drawH = imgH * finalScale;

      // Center on subject center, clamped cleanly so frame stays filled when zoomed >= coverScale
      let drawX = boxX + boxW / 2 - bounds.centerX * drawW + panX;
      let drawY = boxY + boxH / 2 - bounds.centerY * drawH + panY;

      if (drawW >= boxW) {
        drawX = Math.min(boxX, Math.max(boxX + boxW - drawW, drawX));
      } else {
        drawX = boxX + (boxW - drawW) / 2;
      }
      if (drawH >= boxH) {
        drawY = Math.min(boxY, Math.max(boxY + boxH - drawH, drawY));
      } else {
        drawY = boxY + (boxH - drawH) / 2;
      }

      ctx.save();
      traceRoundedRect(ctx, boxX, boxY, boxW, boxH, boxR);
      ctx.fillStyle = '#121215';
      ctx.fill();
      ctx.clip();

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      // Soft studio edge vignette blending original photo perimeter into #09090B
      const vignette = ctx.createRadialGradient(
        boxX + boxW / 2,
        boxY + boxH / 2,
        Math.min(boxW, boxH) * 0.34,
        boxX + boxW / 2,
        boxY + boxH / 2,
        Math.max(boxW, boxH) * 0.68
      );
      vignette.addColorStop(0, 'rgba(9, 9, 11, 0)');
      vignette.addColorStop(0.75, 'rgba(9, 9, 11, 0.22)');
      vignette.addColorStop(1, 'rgba(9, 9, 11, 0.68)');
      ctx.fillStyle = vignette;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.restore();

      // Subtle hairline border around rounded photo showcase
      traceRoundedRect(ctx, boxX, boxY, boxW, boxH, boxR);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  } else {
    // Clean empty vitrine prompt before user uploads the real device photo
    const boxW = 820;
    const boxH = 760;
    const boxX = (W - boxW) / 2;
    const boxY = stageCenterY - boxH / 2;

    ctx.save();
    traceRoundedRect(ctx, boxX, boxY, boxW, boxH, 32);
    ctx.fillStyle = '#121215';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    traceRoundedRect(ctx, boxX + 36, boxY + 36, boxW - 72, boxH - 72, 24);
    ctx.setLineDash([12, 10]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const camCx = W / 2;
    const camCy = stageCenterY - 36;
    ctx.strokeStyle = '#A1A1AA';
    ctx.lineWidth = 3;
    traceRoundedRect(ctx, camCx - 42, camCy - 28, 84, 58, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(camCx, camCy + 2, 15, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 30px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#E4E4E7';
    ctx.fillText('Anexe a foto real do aparelho', camCx, camCy + 76);

    ctx.font = '500 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#71717A';
    ctx.fillText('Centralização automática · Opção de recorte sem fundo', camCx, camCy + 116);
  }

  // 4. Bottom Executive Typographic Block (Model + Cash Price + Optional Accepted Payment Badges)
  const bottomDivider = ctx.createLinearGradient(140, 0, W - 140, 0);
  bottomDivider.addColorStop(0, 'rgba(255, 255, 255, 0)');
  bottomDivider.addColorStop(0.5, 'rgba(228, 228, 231, 0.22)');
  bottomDivider.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.strokeStyle = bottomDivider;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(140, 1280);
  ctx.lineTo(W - 140, 1280);
  ctx.stroke();

  const hasBadges = data.acceptsCrediario || data.acceptsCreditCard;

  // Device Model Headline
  const modelTitle = (data.modelName || '').trim() || 'Modelo do Aparelho';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let titleFontSize = 54;
  ctx.font = `800 ${titleFontSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
  let titleLines = wrapTextLines(ctx, modelTitle, 900, 2);
  if (titleLines.length > 1) {
    titleFontSize = 46;
    ctx.font = `800 ${titleFontSize}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
    titleLines = wrapTextLines(ctx, modelTitle, 900, 2);
  }

  const baseShift = hasBadges ? 0 : 34;
  ctx.fillStyle = '#FFFFFF';
  if (titleLines.length === 1) {
    ctx.fillText(titleLines[0], W / 2, 1372 + baseShift);
  } else {
    ctx.fillText(titleLines[0], W / 2, 1354 + baseShift);
    ctx.fillText(titleLines[1], W / 2, 1410 + baseShift);
  }

  // Prominent Cash Price ("VALOR À VISTA")
  const priceLabelY = (titleLines.length > 1 ? 1488 : 1468) + baseShift;
  ctx.font = '700 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#A1A1AA';
  drawTrackedTextCentered(ctx, 'VALOR À VISTA', W / 2, priceLabelY, 5);

  const cashFormatted = formatBRL(data.cashPrice);
  ctx.textAlign = 'center';
  ctx.font = '800 94px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(cashFormatted, W / 2, priceLabelY + 96);

  // Discrete Silver/White Badges ONLY if toggled on
  if (hasBadges) {
    const badges: string[] = [];
    if (data.acceptsCrediario) badges.push('Aceitamos Crediário da Loja');
    if (data.acceptsCreditCard) {
      badges.push(data.acceptsCrediario ? 'Cartão de Crédito' : 'Aceitamos Cartão de Crédito');
    }

    ctx.font = '600 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    const badgeH = 54;
    const badgePadX = 32;
    const badgeGap = 18;
    const badgeWidths = badges.map((b) => Math.ceil(ctx.measureText(b).width) + badgePadX * 2);
    const totalW =
      badgeWidths.reduce((sum, bw) => sum + bw, 0) + badgeGap * Math.max(0, badges.length - 1);

    const badgeY = Math.min(1760, priceLabelY + 148);
    if (totalW <= 920) {
      let curX = (W - totalW) / 2;
      badges.forEach((label, idx) => {
        drawPaymentBadge(ctx, curX, badgeY, badgeWidths[idx], badgeH, label);
        curX += badgeWidths[idx] + badgeGap;
      });
    } else {
      badges.forEach((label, idx) => {
        const bw = badgeWidths[idx];
        drawPaymentBadge(ctx, (W - bw) / 2, badgeY + idx * (badgeH + 14), bw, badgeH, label);
      });
    }
  }
}

export async function exportAdPosterBlob(
  data: AdPosterData,
  processedPhoto: ProcessedProductPhoto | null,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font promise error
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = AD_CANVAS_WIDTH;
  canvas.height = AD_CANVAS_HEIGHT;
  renderAdPosterToCanvas(canvas, data, processedPhoto);

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob),
      mimeType,
      mimeType === 'image/jpeg' ? 0.96 : 1
    );
  });
}
