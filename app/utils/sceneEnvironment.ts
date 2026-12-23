import { computeUnitSquareToQuadHomography, invertMat3, projectPoint, quadBounds, type Quad } from "./homography";
import type { PieceTexture } from "./coupletTexture";
import { PIECE_STACK_ORDER, type PieceId, type PiecePlacement } from "./sceneGeometry";

export interface EnvironmentSettings {
  enabled: boolean;
  strength: number;
  brightnessOffset: number;
  colorMatch: number;
  surfaceRelief: number;
}

export const DEFAULT_ENVIRONMENT_SETTINGS: EnvironmentSettings = {
  enabled: true,
  strength: 0.78,
  brightnessOffset: 0,
  colorMatch: 0.65,
  surfaceRelief: 0.55,
};

export interface LuminanceStats {
  p02: number;
  p05: number;
  p50: number;
  p60: number;
  p80: number;
  p85: number;
  p95: number;
  p96: number;
  blackFloorRgb: [number, number, number];
  illuminantRgb: [number, number, number];
  sceneSaturation: number;
  summaryLabel: string;
}

export interface SceneEnvironmentModel extends LuminanceStats {
  width: number;
  height: number;
  broadRgb: Float32Array;
  broadLum: Float32Array;
  shadowLum: Float32Array;
  lightDir: { x: number; y: number };
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * 2-pass separable box blur with edge clamping (O(w*h*channels) per pass).
 */
export function boxBlurSeparable(
  src: Float32Array,
  w: number,
  h: number,
  channels: number,
  radius: number,
): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0 || w <= 0 || h <= 0) return new Float32Array(src);

  const windowSize = r * 2 + 1;
  const invWindow = 1 / windowSize;
  let cur = new Float32Array(src);
  let tmp = new Float32Array(src.length);

  for (let pass = 0; pass < 2; pass++) {
    // Horizontal pass
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w * channels;
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          const sx = k < 0 ? 0 : k >= w ? w - 1 : k;
          sum += cur[rowOffset + sx * channels + c]!;
        }
        tmp[rowOffset + c] = sum * invWindow;
        for (let x = 1; x < w; x++) {
          const addX = x + r >= w ? w - 1 : x + r;
          const subX = x - r - 1 < 0 ? 0 : x - r - 1;
          sum += cur[rowOffset + addX * channels + c]! - cur[rowOffset + subX * channels + c]!;
          tmp[rowOffset + x * channels + c] = sum * invWindow;
        }
      }
    }

    // Vertical pass
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          const sy = k < 0 ? 0 : k >= h ? h - 1 : k;
          sum += tmp[(sy * w + x) * channels + c]!;
        }
        cur[x * channels + c] = sum * invWindow;
        for (let y = 1; y < h; y++) {
          const addY = y + r >= h ? h - 1 : y + r;
          const subY = y - r - 1 < 0 ? 0 : y - r - 1;
          sum += tmp[(addY * w + x) * channels + c]! - tmp[(subY * w + x) * channels + c]!;
          cur[(y * w + x) * channels + c] = sum * invWindow;
        }
      }
    }
  }

  return cur;
}

export function computeLuminanceStats(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
): LuminanceStats {
  const count = Math.max(1, w * h);
  const hist = new Uint32Array(256);
  const satHist = new Uint32Array(256);
  let satCount = 0;

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const r = pixels[o]!;
    const g = pixels[o + 1]!;
    const b = pixels[o + 2]!;
    const lumByte = clamp(Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b), 0, 255);
    hist[lumByte] = hist[lumByte]! + 1;

    const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
    if (maxC > 12) {
      const satByte = clamp(Math.round(((maxC - minC) / maxC) * 255), 0, 255);
      satHist[satByte] = satHist[satByte]! + 1;
      satCount++;
    }
  }

  const percentile = (q: number): number => {
    const target = q * count;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i]!;
      if (acc >= target) return i / 255;
    }
    return 1;
  };

  const p02 = percentile(0.02);
  const p05 = percentile(0.05);
  const p50 = percentile(0.50);
  const p60 = percentile(0.60);
  const p80 = percentile(0.80);
  const p85 = percentile(0.85);
  const p95 = percentile(0.95);
  const p96 = percentile(0.96);

  let sceneSaturation = 0.25;
  if (satCount > 0) {
    const target = satCount * 0.5;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += satHist[i]!;
      if (acc >= target) {
        sceneSaturation = i / 255;
        break;
      }
    }
  }

  const darkThresh = Math.max(p05, 0.04);
  let dr = 0, dg = 0, db = 0, dn = 0;
  let ir = 0, ig = 0, ib = 0, inCount = 0;
  let ar = 0, ag = 0, ab = 0;

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const r = pixels[o]! / 255;
    const g = pixels[o + 1]! / 255;
    const b = pixels[o + 2]! / 255;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    ar += r;
    ag += g;
    ab += b;
    if (l <= darkThresh) {
      dr += r;
      dg += g;
      db += b;
      dn++;
    }
    if (l >= p60 && l <= p96) {
      ir += r;
      ig += g;
      ib += b;
      inCount++;
    }
  }

  const blackFloorRgb: [number, number, number] = dn > 0
    ? [
      clamp(dr / dn, 0, 0.22),
      clamp(dg / dn, 0, 0.22),
      clamp(db / dn, 0, 0.22),
    ]
    : [0, 0, 0];

  const baseR = inCount > 0 ? ir / inCount : ar / count;
  const baseG = inCount > 0 ? ig / inCount : ag / count;
  const baseB = inCount > 0 ? ib / inCount : ab / count;
  const baseLum = Math.max(0.05, 0.2126 * baseR + 0.7152 * baseG + 0.0722 * baseB);
  const illuminantRgb: [number, number, number] = [
    clamp(1 + (baseR / baseLum - 1) * 0.65, 0.82, 1.20),
    clamp(1 + (baseG / baseLum - 1) * 0.65, 0.82, 1.20),
    clamp(1 + (baseB / baseLum - 1) * 0.65, 0.82, 1.20),
  ];

  const brightnessTag = (p85 < 0.42 || p50 < 0.26)
    ? "偏暗环境"
    : (p50 > 0.68 || p85 > 0.88)
      ? "明亮环境"
      : "自然光线";
  const warmDiff = illuminantRgb[0] - illuminantRgb[2];
  const colorTag = warmDiff > 0.055
    ? "暖色调"
    : warmDiff < -0.055
      ? "冷色调"
      : "中性白平衡";

  return {
    p02,
    p05,
    p50,
    p60,
    p80,
    p85,
    p95,
    p96,
    blackFloorRgb,
    illuminantRgb,
    sceneSaturation,
    summaryLabel: `${brightnessTag} · ${colorTag}`,
  };
}

export function analyzeSceneEnvironment(
  source: HTMLImageElement | HTMLCanvasElement,
): SceneEnvironmentModel {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const maxDim = 160;
  const scale = Math.min(1, maxDim / Math.max(1, srcW, srcH));
  const w = Math.max(8, Math.round(srcW * scale));
  const h = Math.max(8, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    const empty = new Float32Array(w * h);
    return {
      width: w,
      height: h,
      broadRgb: new Float32Array(w * h * 3),
      broadLum: empty,
      shadowLum: empty,
      p02: 0,
      p05: 0,
      p50: 0.5,
      p60: 0.6,
      p80: 0.8,
      p85: 0.85,
      p95: 0.95,
      p96: 0.96,
      blackFloorRgb: [0, 0, 0],
      illuminantRgb: [1, 1, 1],
      sceneSaturation: 0.25,
      lightDir: { x: 0.28, y: 0.96 },
      summaryLabel: "自然光线 · 中性白平衡",
    };
  }

  ctx.drawImage(source, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const stats = computeLuminanceStats(pixels, w, h);

  const count = w * h;
  const rgb = new Float32Array(count * 3);
  const lum = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const r = pixels[o]! / 255;
    const g = pixels[o + 1]! / 255;
    const b = pixels[o + 2]! / 255;
    rgb[i * 3] = r;
    rgb[i * 3 + 1] = g;
    rgb[i * 3 + 2] = b;
    lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const longest = Math.max(w, h);
  const broadRadius = Math.max(4, Math.round(longest * 0.09));
  const shadowRadius = Math.max(2, Math.round(longest * 0.025));

  const broadRgb = boxBlurSeparable(rgb, w, h, 3, broadRadius);
  const broadLum = boxBlurSeparable(lum, w, h, 1, broadRadius);
  const shadowLum = boxBlurSeparable(lum, w, h, 1, shadowRadius);

  // Estimate dominant shadow direction from spatial gradient of broad luminance.
  let gxSum = 0;
  let gySum = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      gxSum += broadLum[idx - 1]! - broadLum[idx + 1]!;
      gySum += broadLum[idx - w]! - broadLum[idx + w]!;
    }
  }
  const n = Math.max(1, (w - 2) * (h - 2));
  const rawX = (gxSum / n) * 28 + 0.25;
  const rawY = (gySum / n) * 28 + 0.85;
  const dirLen = Math.hypot(rawX, rawY) || 1;

  return {
    ...stats,
    width: w,
    height: h,
    broadRgb,
    broadLum,
    shadowLum,
    lightDir: { x: rawX / dirLen, y: rawY / dirLen },
  };
}

function sampleScalarField(field: Float32Array, w: number, h: number, fx: number, fy: number): number {
  const x = clamp(fx, 0, w - 1);
  const y = clamp(fy, 0, h - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1 < w ? x0 + 1 : x0;
  const y1 = y0 + 1 < h ? y0 + 1 : y0;
  const tx = x - x0;
  const ty = y - y0;
  const v00 = field[y0 * w + x0]!;
  const v10 = field[y0 * w + x1]!;
  const v01 = field[y1 * w + x0]!;
  const v11 = field[y1 * w + x1]!;
  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  return top + (bot - top) * ty;
}

function sampleRgbField(
  field: Float32Array,
  w: number,
  h: number,
  fx: number,
  fy: number,
  out: [number, number, number],
): void {
  const x = clamp(fx, 0, w - 1);
  const y = clamp(fy, 0, h - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1 < w ? x0 + 1 : x0;
  const y1 = y0 + 1 < h ? y0 + 1 : y0;
  const tx = x - x0;
  const ty = y - y0;
  const i00 = (y0 * w + x0) * 3;
  const i10 = (y0 * w + x1) * 3;
  const i01 = (y1 * w + x0) * 3;
  const i11 = (y1 * w + x1) * 3;
  for (let c = 0; c < 3; c++) {
    const top = field[i00 + c]! + (field[i10 + c]! - field[i00 + c]!) * tx;
    const bot = field[i01 + c]! + (field[i11 + c]! - field[i01 + c]!) * tx;
    out[c] = top + (bot - top) * ty;
  }
}

function softKnee(v: number): number {
  if (v <= 0) return 0;
  if (v <= 0.94) return v;
  const excess = v - 0.94;
  return Math.min(1, 0.94 + excess / (1 + excess * 4));
}

export interface WarpedPatch {
  x: number;
  y: number;
  canvas: HTMLCanvasElement;
}

export function renderWarpedPiecePatch(
  texture: PieceTexture,
  quad: Quad,
  targetW: number,
  targetH: number,
  bgPixels: Uint8ClampedArray | null,
  env: SceneEnvironmentModel,
  envSettings: EnvironmentSettings,
): WarpedPatch | null {
  const hMat = computeUnitSquareToQuadHomography(quad);
  if (!hMat) return null;
  const invH = invertMat3(hMat);
  if (!invH) return null;

  const bounds = quadBounds(quad);
  const minX = Math.max(0, Math.floor(bounds.minX) - 1);
  const minY = Math.max(0, Math.floor(bounds.minY) - 1);
  const maxX = Math.min(targetW, Math.ceil(bounds.maxX) + 1);
  const maxY = Math.min(targetH, Math.ceil(bounds.maxY) + 1);
  const patchW = maxX - minX;
  const patchH = maxY - minY;
  if (patchW <= 0 || patchH <= 0) return null;

  const patchCanvas = document.createElement("canvas");
  patchCanvas.width = patchW;
  patchCanvas.height = patchH;
  const ctx = patchCanvas.getContext("2d");
  if (!ctx) return null;

  const imgData = ctx.createImageData(patchW, patchH);
  const out = imgData.data;

  // Estimate mean local illumination underneath this piece using a 3x3 sample grid.
  let pieceLumSum = 0;
  let pieceLumCount = 0;
  for (let iy = 0; iy < 3; iy++) {
    const v = 0.2 + iy * 0.3;
    for (let ix = 0; ix < 3; ix++) {
      const u = 0.2 + ix * 0.3;
      const pt = projectPoint(hMat, u, v);
      if (pt.w > 1e-6) {
        const fx = (pt.x / Math.max(1, targetW)) * env.width;
        const fy = (pt.y / Math.max(1, targetH)) * env.height;
        pieceLumSum += sampleScalarField(env.shadowLum, env.width, env.height, fx, fy);
        pieceLumCount++;
      }
    }
  }
  const pieceMeanL = pieceLumCount > 0 ? pieceLumSum / pieceLumCount : env.p50;

  const matchEnabled = envSettings.enabled;
  const strength = clamp01(envSettings.strength);
  const colorMatch = clamp01(envSettings.colorMatch);
  const relief = clamp01(envSettings.surfaceRelief);
  const sceneLight = clamp(env.p85 * 0.65 + env.p50 * 0.35, 0.16, 1.0);
  const rawExp = clamp(Math.pow(sceneLight / 0.68, 0.58), 0.48, 1.12);
  const expGain = (1 + (rawExp - 1) * strength) * Math.pow(2, envSettings.brightnessOffset * 1.4);
  const tintAmt = colorMatch * (0.35 + 0.65 * strength);
  const desatAmt = env.sceneSaturation < 0.34
    ? clamp((0.34 - env.sceneSaturation) / 0.34, 0, 1) * 0.32 * strength
    : 0;
  const liftAmt = strength * 0.72;
  const floorR = env.blackFloorRgb[0] * liftAmt;
  const floorG = env.blackFloorRgb[1] * liftAmt;
  const floorB = env.blackFloorRgb[2] * liftAmt;

  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = invH;
  const envScaleX = env.width / Math.max(1, targetW);
  const envScaleY = env.height / Math.max(1, targetH);
  const broadRgbTmp: [number, number, number] = [1, 1, 1];
  const mips = texture.mips;
  const maxMip = mips.length - 1;
  const texW = texture.width;
  const texH = texture.height;

  for (let py = 0; py < patchH; py++) {
    const sy = minY + py + 0.5;
    const fy = sy * envScaleY;
    for (let px = 0; px < patchW; px++) {
      const sx = minX + px + 0.5;
      const w = m6 * sx + m7 * sy + m8;
      if (w <= 1e-6) continue;

      const invW = 1 / w;
      const u = (m0 * sx + m1 * sy + m2) * invW;
      const v = (m3 * sx + m4 * sy + m5) * invW;

      // Exact quotient-rule Jacobian step per output pixel.
      const dudx = (m0 - m6 * u) * invW;
      const dudy = (m1 - m7 * u) * invW;
      const dvdx = (m3 - m6 * v) * invW;
      const dvdy = (m4 - m7 * v) * invW;
      const duStep = Math.hypot(dudx, dudy);
      const dvStep = Math.hypot(dvdx, dvdy);

      const distU = u < 1 - u ? u : 1 - u;
      const distV = v < 1 - v ? v : 1 - v;
      const edgeU = duStep > 1e-8 ? clamp01(distU / duStep + 0.5) : (u >= 0 && u <= 1 ? 1 : 0);
      if (edgeU <= 0) continue;
      const edgeV = dvStep > 1e-8 ? clamp01(distV / dvStep + 0.5) : (v >= 0 && v <= 1 ? 1 : 0);
      const edgeAlpha = edgeU * edgeV;
      if (edgeAlpha <= 0) continue;

      // Pick mip level matching footprint.
      const texSpan = Math.max(duStep * texW, dvStep * texH, 1);
      const level = clamp(Math.floor(Math.log2(texSpan)), 0, maxMip);
      const mip = mips[level]!;
      const mw = mip.width;
      const mh = mip.height;
      const mdata = mip.data;

      const tx = clamp(u, 0, 1) * (mw - 1);
      const ty = clamp(v, 0, 1) * (mh - 1);
      const x0 = Math.floor(tx);
      const y0 = Math.floor(ty);
      const x1 = x0 + 1 < mw ? x0 + 1 : x0;
      const y1 = y0 + 1 < mh ? y0 + 1 : y0;
      const fxFrac = tx - x0;
      const fyFrac = ty - y0;

      const i00 = (y0 * mw + x0) * 4;
      const i10 = (y0 * mw + x1) * 4;
      const i01 = (y1 * mw + x0) * 4;
      const i11 = (y1 * mw + x1) * 4;

      const w00 = (1 - fxFrac) * (1 - fyFrac);
      const w10 = fxFrac * (1 - fyFrac);
      const w01 = (1 - fxFrac) * fyFrac;
      const w11 = fxFrac * fyFrac;

      const a00 = mdata[i00 + 3]!;
      const a10 = mdata[i10 + 3]!;
      const a01 = mdata[i01 + 3]!;
      const a11 = mdata[i11 + 3]!;

      const sa = w00 * a00 + w10 * a10 + w01 * a01 + w11 * a11;
      if (sa <= 0.5) continue;

      // Premultiplied RGB interpolation prevents dark fringes on rounded corners.
      const pr = w00 * mdata[i00]! * a00 + w10 * mdata[i10]! * a10 + w01 * mdata[i01]! * a01 + w11 * mdata[i11]! * a11;
      const pg = w00 * mdata[i00 + 1]! * a00 + w10 * mdata[i10 + 1]! * a10 + w01 * mdata[i01 + 1]! * a01 + w11 * mdata[i11 + 1]! * a11;
      const pb = w00 * mdata[i00 + 2]! * a00 + w10 * mdata[i10 + 2]! * a10 + w01 * mdata[i01 + 2]! * a01 + w11 * mdata[i11 + 2]! * a11;

      const invSa = 1 / (sa * 255);
      let r = pr * invSa;
      let g = pg * invSa;
      let b = pb * invSa;

      if (matchEnabled) {
        const fx = sx * envScaleX;
        const localShadowL = sampleScalarField(env.shadowLum, env.width, env.height, fx, fy);
        const localBroadL = sampleScalarField(env.broadLum, env.width, env.height, fx, fy);
        sampleRgbField(env.broadRgb, env.width, env.height, fx, fy, broadRgbTmp);

        const gradRatio = clamp(Math.pow(Math.max(localShadowL, 0.03) / Math.max(pieceMeanL, 0.04), 0.52), 0.52, 1.28);
        const placeRatio = clamp(Math.pow(Math.max(localBroadL, 0.04) / Math.max(env.p50, 0.08), 0.22), 0.78, 1.18);
        const lumGain = expGain * (1 + (gradRatio * placeRatio - 1) * strength);

        const bLum = Math.max(localBroadL, 0.06);
        const locR = clamp(broadRgbTmp[0] / bLum, 0.78, 1.24);
        const locG = clamp(broadRgbTmp[1] / bLum, 0.78, 1.24);
        const locB = clamp(broadRgbTmp[2] / bLum, 0.78, 1.24);

        const tintR = env.illuminantRgb[0] * 0.70 + locR * 0.30;
        const tintG = env.illuminantRgb[1] * 0.70 + locG * 0.30;
        const tintB = env.illuminantRgb[2] * 0.70 + locB * 0.30;

        let reliefMul = 1;
        if (bgPixels && relief > 0.001) {
          const ix = minX + px;
          const iy = minY + py;
          if (ix >= 0 && ix < targetW && iy >= 0 && iy < targetH) {
            const bo = (iy * targetW + ix) * 4;
            const bgL = (0.2126 * bgPixels[bo]! + 0.7152 * bgPixels[bo + 1]! + 0.0722 * bgPixels[bo + 2]!) / 255;
            const hp = clamp(bgL - localShadowL, -0.22, 0.22);
            reliefMul = 1 + hp * relief * 0.42;
          }
        }

        const totalScale = lumGain * reliefMul;
        r *= totalScale * (1 + (tintR - 1) * tintAmt);
        g *= totalScale * (1 + (tintG - 1) * tintAmt);
        b *= totalScale * (1 + (tintB - 1) * tintAmt);

        if (desatAmt > 0.001) {
          const lNow = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r += (lNow - r) * desatAmt;
          g += (lNow - g) * desatAmt;
          b += (lNow - b) * desatAmt;
        }

        // Camera black-level floor lift
        r = floorR + r * (1 - floorR);
        g = floorG + g * (1 - floorG);
        b = floorB + b * (1 - floorB);

        r = softKnee(r);
        g = softKnee(g);
        b = softKnee(b);
      }

      const outIdx = (py * patchW + px) * 4;
      out[outIdx] = clamp(Math.round(r * 255), 0, 255);
      out[outIdx + 1] = clamp(Math.round(g * 255), 0, 255);
      out[outIdx + 2] = clamp(Math.round(b * 255), 0, 255);
      out[outIdx + 3] = clamp(Math.round((sa / 255) * edgeAlpha * 255), 0, 255);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return { x: minX, y: minY, canvas: patchCanvas };
}

export function drawPieceContactShadow(
  ctx: CanvasRenderingContext2D,
  quad: Quad,
  renderScale: number,
  env: SceneEnvironmentModel,
  envSettings: EnvironmentSettings,
): void {
  const reliefFactor = envSettings.enabled
    ? 0.4 + clamp01(envSettings.surfaceRelief) * 0.6
    : 0.45;
  const dist = Math.max(1.5, 4.2 * renderScale);
  const blur = Math.max(2, 6.5 * renderScale);
  const ox = env.lightDir.x * dist;
  const oy = env.lightDir.y * dist;

  const traceQuad = (dx = 0, dy = 0) => {
    ctx.beginPath();
    ctx.moveTo(quad[0].x + dx, quad[0].y + dy);
    ctx.lineTo(quad[1].x + dx, quad[1].y + dy);
    ctx.lineTo(quad[2].x + dx, quad[2].y + dy);
    ctx.lineTo(quad[3].x + dx, quad[3].y + dy);
    ctx.closePath();
  };

  ctx.save();
  ctx.globalCompositeOperation = "multiply";

  // Directional soft contact shadow
  ctx.shadowColor = `rgba(30, 18, 12, ${(0.34 * reliefFactor).toFixed(3)})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = ox;
  ctx.shadowOffsetY = oy;
  ctx.fillStyle = "rgba(0, 0, 0, 0.04)";
  traceQuad();
  ctx.fill();

  // Tight paper edge AO
  ctx.shadowColor = `rgba(26, 14, 10, ${(0.24 * reliefFactor).toFixed(3)})`;
  ctx.shadowBlur = Math.max(1, 2.2 * renderScale);
  ctx.shadowOffsetX = ox * 0.25;
  ctx.shadowOffsetY = oy * 0.25;
  ctx.fillStyle = "rgba(0, 0, 0, 0.02)";
  traceQuad();
  ctx.fill();

  ctx.restore();
}

function makePatchKey(
  quad: Quad,
  texKey: string,
  targetW: number,
  targetH: number,
  envSettings: EnvironmentSettings,
): string {
  const coords = quad.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("|");
  return `${texKey}|${targetW}x${targetH}|${coords}|${envSettings.enabled ? 1 : 0}|${envSettings.strength.toFixed(2)}|${envSettings.brightnessOffset.toFixed(2)}|${envSettings.colorMatch.toFixed(2)}|${envSettings.surfaceRelief.toFixed(2)}`;
}

export function createSceneCompositor() {
  const cache = new Map<PieceId, { key: string; patch: WarpedPatch }>();

  function clearCache() {
    cache.clear();
  }

  function renderPreview(
    canvas: HTMLCanvasElement,
    bgImg: HTMLImageElement,
    bgPixels: Uint8ClampedArray | null,
    placements: Record<PieceId, PiecePlacement>,
    textures: Record<PieceId, PieceTexture>,
    env: SceneEnvironmentModel,
    envSettings: EnvironmentSettings,
  ): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    if (w <= 0 || h <= 0) return;

    const sx = w / Math.max(1, bgImg.naturalWidth);
    const sy = h / Math.max(1, bgImg.naturalHeight);
    const renderScale = Math.min(1.5, Math.max(0.45, Math.max(w, h) / 1000));

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(bgImg, 0, 0, w, h);

    for (const id of PIECE_STACK_ORDER) {
      const piece = placements[id];
      const texture = textures[id];
      if (!piece?.visible || !texture) continue;

      const scaledQuad: Quad = [
        { x: piece.corners[0].x * sx, y: piece.corners[0].y * sy },
        { x: piece.corners[1].x * sx, y: piece.corners[1].y * sy },
        { x: piece.corners[2].x * sx, y: piece.corners[2].y * sy },
        { x: piece.corners[3].x * sx, y: piece.corners[3].y * sy },
      ];

      drawPieceContactShadow(ctx, scaledQuad, renderScale, env, envSettings);

      const key = makePatchKey(scaledQuad, texture.key, w, h, envSettings);
      const cached = cache.get(id);
      let patch: WarpedPatch | null;
      if (cached && cached.key === key) {
        patch = cached.patch;
      } else {
        patch = renderWarpedPiecePatch(texture, scaledQuad, w, h, bgPixels, env, envSettings);
        if (patch) cache.set(id, { key, patch });
      }
      if (patch) {
        ctx.drawImage(patch.canvas, patch.x, patch.y);
      }
    }
  }

  async function renderExportBlob(
    bgImg: HTMLImageElement,
    placements: Record<PieceId, PiecePlacement>,
    textures: Record<PieceId, PieceTexture>,
    env: SceneEnvironmentModel,
    envSettings: EnvironmentSettings,
    mimeType: "image/png" | "image/jpeg",
    quality = 0.94,
  ): Promise<Blob> {
    const natW = bgImg.naturalWidth;
    const natH = bgImg.naturalHeight;
    const maxEdge = 3000;
    const ratio = Math.min(1, maxEdge / Math.max(1, natW, natH));
    const w = Math.max(1, Math.round(natW * ratio));
    const h = Math.max(1, Math.round(natH * ratio));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas context unavailable");

    ctx.drawImage(bgImg, 0, 0, w, h);
    let bgPixels: Uint8ClampedArray | null = null;
    try {
      bgPixels = ctx.getImageData(0, 0, w, h).data;
    } catch {
      bgPixels = null;
    }

    const renderScale = Math.max(0.75, Math.max(w, h) / 1000);
    for (const id of PIECE_STACK_ORDER) {
      const piece = placements[id];
      const texture = textures[id];
      if (!piece?.visible || !texture) continue;

      const scaledQuad: Quad = [
        { x: piece.corners[0].x * ratio, y: piece.corners[0].y * ratio },
        { x: piece.corners[1].x * ratio, y: piece.corners[1].y * ratio },
        { x: piece.corners[2].x * ratio, y: piece.corners[2].y * ratio },
        { x: piece.corners[3].x * ratio, y: piece.corners[3].y * ratio },
      ];

      drawPieceContactShadow(ctx, scaledQuad, renderScale, env, envSettings);
      const patch = renderWarpedPiecePatch(texture, scaledQuad, w, h, bgPixels, env, envSettings);
      if (patch) {
        ctx.drawImage(patch.canvas, patch.x, patch.y);
      }
    }

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Failed to encode image"));
        },
        mimeType,
        mimeType === "image/jpeg" ? quality : undefined,
      );
    });
  }

  return { renderPreview, renderExportBlob, clearCache };
}
