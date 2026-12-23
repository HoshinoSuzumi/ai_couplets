import type { Couplet } from "#shared/types";
import type { CoupletStyle } from "./couplet";
import { CANONICAL_SIZES, type PieceId } from "./sceneGeometry";

export interface MipLevel {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface PieceTexture {
  id: PieceId;
  width: number;
  height: number;
  mips: MipLevel[];
  key: string;
}

let patternPromise: Promise<HTMLImageElement | null> | null = null;

function loadVermilionPattern(): Promise<HTMLImageElement | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!patternPromise) {
    patternPromise = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = "/pattern/vermilion.webp";
    });
  }
  return patternPromise;
}

export async function ensureCoupletFonts(couplet: Couplet, settings: CoupletStyle): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  const center = settings.replaceFu ? couplet.summary : "福";
  const glyphs = `${couplet.banner}${couplet.upperLine}${couplet.lowerLine}${center}永`;
  const activeFamily = settings.cursive ? "Spring Cao" : "Spring Kai";
  const loads = [
    document.fonts.load('400 48px "Spring Preview"', glyphs),
    document.fonts.load(`400 48px "${activeFamily}"`, glyphs),
  ];
  await Promise.allSettled(loads);
  await Promise.race([
    document.fonts.ready,
    new Promise(resolve => window.setTimeout(resolve, 1800)),
  ]);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTiledPattern(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  tileW: number,
  posXPercent: number,
  posYPercent: number,
) {
  if (!img.naturalWidth || !img.naturalHeight) return;
  const tileH = tileW * (img.naturalHeight / img.naturalWidth);
  if (tileW <= 1 || tileH <= 1) return;

  let ox = ((width - tileW) * (posXPercent / 100)) % tileW;
  let oy = ((height - tileH) * (posYPercent / 100)) % tileH;
  if (ox > 0) ox -= tileW;
  if (oy > 0) oy -= tileH;

  for (let y = oy; y < height; y += tileH) {
    for (let x = ox; x < width; x += tileW) {
      ctx.drawImage(img, x, y, tileW, tileH);
    }
  }
}

function drawGoldFrames(ctx: CanvasRenderingContext2D, w: number, h: number, unitPx: number) {
  const strokeW = Math.max(1, 0.18 * unitPx);

  // Outer .frame border inset 1.18cqw
  const innerInset = 1.18 * unitPx;
  ctx.save();
  ctx.strokeStyle = "rgba(244, 199, 117, 0.65)";
  ctx.lineWidth = strokeW;
  ctx.strokeRect(
    innerInset + strokeW * 0.5,
    innerInset + strokeW * 0.5,
    w - (innerInset + strokeW * 0.5) * 2,
    h - (innerInset + strokeW * 0.5) * 2,
  );

  // Four corner L-brackets matching .frame::before (inset 0.58cqw, arm 3.2cqw)
  const outerInset = 0.58 * unitPx + strokeW * 0.5;
  const arm = Math.min(3.2 * unitPx, w * 0.35, h * 0.35);
  const left = outerInset;
  const right = w - outerInset;
  const top = outerInset;
  const bottom = h - outerInset;

  ctx.strokeStyle = "rgba(255, 220, 144, 0.62)";
  ctx.beginPath();
  // Top-left
  ctx.moveTo(left, top + arm);
  ctx.lineTo(left, top);
  ctx.lineTo(left + arm, top);
  // Top-right
  ctx.moveTo(right - arm, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, top + arm);
  // Bottom-right
  ctx.moveTo(right, bottom - arm);
  ctx.lineTo(right, bottom);
  ctx.lineTo(right - arm, bottom);
  // Bottom-left
  ctx.moveTo(left + arm, bottom);
  ctx.lineTo(left, bottom);
  ctx.lineTo(left, bottom - arm);
  ctx.stroke();
  ctx.restore();
}

function createFontString(fontPx: number, cursive: boolean): string {
  return cursive
    ? `400 ${fontPx}px "Spring Cao", "Kaiti SC", STKaiti, KaiTi, serif`
    : `400 ${fontPx}px "Spring Preview", "Spring Kai", "Kaiti SC", STKaiti, KaiTi, serif`;
}

function renderPieceCanvas(
  id: PieceId,
  couplet: Couplet,
  settings: CoupletStyle,
  patternImg: HTMLImageElement | null,
  unitPx: number,
): HTMLCanvasElement {
  const size = CANONICAL_SIZES[id];
  const width = Math.round(size.w * unitPx);
  const height = Math.round(size.h * unitPx);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, width, height, 0.4 * unitPx);
  ctx.clip();

  // Vermilion paper base
  ctx.fillStyle = "#d3291f";
  ctx.fillRect(0, 0, width, height);

  if (patternImg) {
    const isLeftSlot = id === "upperLine" ? !settings.invertCouplet : id === "lowerLine" ? settings.invertCouplet : false;
    if (id === "banner") {
      drawTiledPattern(ctx, patternImg, width, height, 70 * unitPx, 60, 80);
    } else if (id === "summary") {
      drawTiledPattern(ctx, patternImg, width, height, 61 * unitPx, 50, 50);
    } else if (isLeftSlot) {
      drawTiledPattern(ctx, patternImg, width, height, 70 * unitPx, 46, 0);
    } else {
      drawTiledPattern(ctx, patternImg, width, height, 70 * unitPx, 6, 37);
    }
  }

  // Subtle inner edge vignette matching inset 0 0 .3cqw #9922104a
  ctx.save();
  ctx.strokeStyle = "rgba(153, 34, 16, 0.29)";
  ctx.lineWidth = Math.max(1, 0.6 * unitPx);
  drawRoundedRectPath(ctx, 0, 0, width, height, 0.4 * unitPx);
  ctx.stroke();
  ctx.restore();

  drawGoldFrames(ctx, width, height, unitPx);

  // Typography
  const upper = Array.from(couplet.upperLine);
  const lower = Array.from(couplet.lowerLine);
  const banner = Array.from(couplet.banner);
  const lineFontUnit = Math.min(12.3, 85 / Math.max(1, upper.length, lower.length));
  const bannerFontUnit = Math.min(12.6, 54 / Math.max(1, banner.length));

  const applyInkStyle = () => {
    if (settings.blackText) {
      ctx.fillStyle = "#1c100c";
      ctx.shadowColor = "transparent";
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = "#ffe294";
      ctx.shadowColor = "rgba(116, 32, 11, 0.45)";
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0.2 * unitPx;
      ctx.shadowBlur = 0.4 * unitPx;
    }
  };

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const glyphScale = settings.cursive ? 1.06 : 1;

  if (id === "summary") {
    const letter = settings.replaceFu ? (couplet.summary || "福") : "福";
    const isCustom = letter !== "福";
    const baseFontPx = 24.5 * unitPx * (isCustom ? 0.8 : 1);
    ctx.font = createFontString(baseFontPx, settings.cursive);
    const refMetrics = ctx.measureText("永");
    const yOffset = (refMetrics.actualBoundingBoxAscent - refMetrics.actualBoundingBoxDescent) * 0.5;
    const angle = settings.invertFu ? (135 * Math.PI) / 180 : (-45 * Math.PI) / 180;

    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.rotate(angle);
    if (isCustom) {
      ctx.translate(0, -0.04 * baseFontPx);
    }
    ctx.scale(glyphScale, glyphScale);
    applyInkStyle();
    ctx.fillText(letter, 0, yOffset);
    ctx.restore();
  } else if (id === "banner") {
    const letters = settings.invertCouplet ? [...banner].reverse() : banner;
    const fontPx = bannerFontUnit * unitPx;
    ctx.font = createFontString(fontPx, settings.cursive);
    const refMetrics = ctx.measureText("永");
    const yOffset = (refMetrics.actualBoundingBoxAscent - refMetrics.actualBoundingBoxDescent) * 0.5;
    const pad = 3.6 * unitPx;
    const innerW = width - pad * 2;
    const count = Math.max(1, letters.length);
    const gap = Math.max(0, (innerW - count * fontPx) / (count + 1));

    for (let i = 0; i < letters.length; i++) {
      const cx = count * fontPx >= innerW
        ? pad + (innerW * (i + 0.5)) / count
        : pad + gap * (i + 1) + fontPx * (i + 0.5);
      ctx.save();
      ctx.translate(cx, height * 0.5);
      ctx.scale(glyphScale, glyphScale);
      applyInkStyle();
      ctx.fillText(letters[i]!, 0, yOffset);
      ctx.restore();
    }
  } else {
    const letters = id === "upperLine" ? upper : lower;
    const fontPx = lineFontUnit * unitPx;
    ctx.font = createFontString(fontPx, settings.cursive);
    const refMetrics = ctx.measureText("永");
    const yOffset = (refMetrics.actualBoundingBoxAscent - refMetrics.actualBoundingBoxDescent) * 0.5;
    const pad = 3.3 * unitPx;
    const innerH = height - pad * 2;
    const count = Math.max(1, letters.length);
    const gap = Math.max(0, (innerH - count * fontPx) / (count + 1));

    for (let i = 0; i < letters.length; i++) {
      const cy = count * fontPx >= innerH
        ? pad + (innerH * (i + 0.5)) / count
        : pad + gap * (i + 1) + fontPx * (i + 0.5);
      ctx.save();
      ctx.translate(width * 0.5, cy);
      ctx.scale(glyphScale, glyphScale);
      applyInkStyle();
      ctx.fillText(letters[i]!, 0, yOffset);
      ctx.restore();
    }
  }

  ctx.restore();
  return canvas;
}

function buildMipPyramid(baseCanvas: HTMLCanvasElement): MipLevel[] {
  const mips: MipLevel[] = [];
  let curCanvas = baseCanvas;
  let w = curCanvas.width;
  let h = curCanvas.height;

  while (true) {
    const ctx = curCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) break;
    const imgData = ctx.getImageData(0, 0, w, h);
    mips.push({ width: w, height: h, data: imgData.data });

    if (Math.min(w, h) <= 16) break;
    const nw = Math.max(1, Math.floor(w * 0.5));
    const nh = Math.max(1, Math.floor(h * 0.5));
    if (nw === w && nh === h) break;

    const nextCanvas = document.createElement("canvas");
    nextCanvas.width = nw;
    nextCanvas.height = nh;
    const nctx = nextCanvas.getContext("2d", { willReadFrequently: true });
    if (!nctx) break;
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(curCanvas, 0, 0, nw, nh);
    curCanvas = nextCanvas;
    w = nw;
    h = nh;
  }

  return mips;
}

export function textureCacheKey(couplet: Couplet, settings: CoupletStyle, unitPx = 16): string {
  return JSON.stringify([
    couplet.banner,
    couplet.upperLine,
    couplet.lowerLine,
    settings.replaceFu ? couplet.summary : "福",
    settings.blackText,
    settings.cursive,
    settings.invertFu,
    settings.invertCouplet,
    settings.replaceFu,
    unitPx,
  ]);
}

export async function renderAllPieceTextures(
  couplet: Couplet,
  settings: CoupletStyle,
  unitPx = 16,
): Promise<Record<PieceId, PieceTexture>> {
  const [patternImg] = await Promise.all([
    loadVermilionPattern(),
    ensureCoupletFonts(couplet, settings),
  ]);

  const baseKey = textureCacheKey(couplet, settings, unitPx);
  const ids: PieceId[] = ["banner", "upperLine", "lowerLine", "summary"];
  const result = {} as Record<PieceId, PieceTexture>;

  for (const id of ids) {
    const canvas = renderPieceCanvas(id, couplet, settings, patternImg, unitPx);
    result[id] = {
      id,
      width: canvas.width,
      height: canvas.height,
      mips: buildMipPyramid(canvas),
      key: `${id}:${baseKey}`,
    };
  }

  return result;
}
