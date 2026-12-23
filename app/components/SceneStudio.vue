<script setup lang="ts">
import { fieldLabels, type Work } from "~/utils/couplet";
import {
  renderAllPieceTextures,
  textureCacheKey,
  type PieceTexture,
} from "~/utils/coupletTexture";
import {
  clampCornerToConvex,
  perspectiveGridLines,
  pointInQuad,
  type Point,
  type Quad,
} from "~/utils/homography";
import {
  createSceneCompositor,
  type EnvironmentSettings,
} from "~/utils/sceneEnvironment";
import {
  clonePlacements,
  DEFAULT_ANGLES_DEG,
  getRotationHandlePoint,
  PIECE_STACK_ORDER,
  quadAngleDeg,
  quadCentroid,
  quadScalePercent,
  rotateQuad,
  scaleQuad,
  stretchQuadEdge,
  translateQuad,
  type EdgeHandle,
  type LayoutPreset,
  type PieceId,
  type PiecePlacement,
} from "~/utils/sceneGeometry";

const props = defineProps<{ work: Work }>();
const emit = defineEmits<{ notify: [message: string, failed?: boolean] }>();

const studio = useSceneStudio();
const {
  photoUrl,
  photoName,
  photoImg,
  naturalWidth,
  naturalHeight,
  loadingPhoto,
  envModel,
  envSettings,
  placements,
  selectedPiece,
  mode,
  exportFormat,
  canUndo,
  canRedo,
} = studio;

const dialog = useTemplateRef("dialog");
const fileInput = useTemplateRef("fileInput");
const stageEl = useTemplateRef("stageEl");
const canvasEl = useTemplateRef("canvasEl");
const gizmoEl = useTemplateRef("gizmoEl");
const loupeEl = useTemplateRef("loupeEl");

const isOpen = ref(false);
const dragOver = ref(false);
const comparing = ref(false);
const buildingTextures = ref(false);
const exporting = ref<"copy" | "download" | null>(null);

const displayW = ref(0);
const displayH = ref(0);
const hoveredPiece = ref<PieceId | null>(null);
const liveAngle = ref<number | null>(null);
const loupePos = ref<{ x: number; y: number } | null>(null);

const textures = shallowRef<Record<PieceId, PieceTexture> | null>(null);
let currentTexKey = "";
let texturePromise: Promise<Record<PieceId, PieceTexture>> | null = null;
let bgPixels: Uint8ClampedArray | null = null;
let bgCacheKey = "";
let rafId = 0;
let resizeObserver: ResizeObserver | null = null;

const compositor = createSceneCompositor();

const pieceOrderUI: readonly PieceId[] = ["banner", "upperLine", "lowerLine", "summary"];
const hasPhoto = computed(() => Boolean(photoImg.value && placements.value && envModel.value));

const effectiveEnvSettings = computed<EnvironmentSettings>(() =>
  comparing.value
    ? { ...envSettings.value, enabled: false }
    : envSettings.value,
);

const activePiece = computed<PiecePlacement | null>(() => {
  const id = selectedPiece.value;
  if (!id || !placements.value) return null;
  return placements.value[id];
});

const selectedScalePct = computed(() => {
  if (!activePiece.value || !naturalWidth.value || !naturalHeight.value) return 100;
  return quadScalePercent(activePiece.value.corners, activePiece.value.id, naturalWidth.value, naturalHeight.value);
});

const selectedAngleDeg = computed(() => {
  if (!activePiece.value) return 0;
  return normalizeDeg(Math.round(quadAngleDeg(activePiece.value.corners)));
});

const selectedScreenQuad = computed<Quad | null>(() => {
  if (!activePiece.value || !activePiece.value.visible) return null;
  return toScreenQuad(activePiece.value.corners);
});

const hoveredScreenQuad = computed<Quad | null>(() => {
  const id = hoveredPiece.value;
  if (!id || id === selectedPiece.value || !placements.value) return null;
  const piece = placements.value[id];
  if (!piece.visible) return null;
  return toScreenQuad(piece.corners);
});

const hoveredLabelPos = computed<Point | null>(() => {
  if (!hoveredScreenQuad.value) return null;
  const q = hoveredScreenQuad.value;
  const minY = Math.min(q[0].y, q[1].y, q[2].y, q[3].y);
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) * 0.25;
  return { x: Math.max(24, Math.min(displayW.value - 24, cx)), y: Math.max(16, minY - 10) };
});

const rotHandle = computed<Point | null>(() => {
  if (!selectedScreenQuad.value || mode.value !== "transform") return null;
  return getRotationHandlePoint(selectedScreenQuad.value, 28);
});

const topEdgeMid = computed<Point | null>(() => {
  if (!selectedScreenQuad.value) return null;
  return {
    x: (selectedScreenQuad.value[0].x + selectedScreenQuad.value[1].x) * 0.5,
    y: (selectedScreenQuad.value[0].y + selectedScreenQuad.value[1].y) * 0.5,
  };
});

const edgeHandles = computed<Array<{ edge: EdgeHandle; x: number; y: number }>>(() => {
  if (!selectedScreenQuad.value || mode.value !== "transform") return [];
  const [p0, p1, p2, p3] = selectedScreenQuad.value;
  const defs: Array<{ edge: EdgeHandle; a: Point; b: Point }> = [
    { edge: "top", a: p0, b: p1 },
    { edge: "right", a: p1, b: p2 },
    { edge: "bottom", a: p2, b: p3 },
    { edge: "left", a: p3, b: p0 },
  ];
  return defs
    .filter(({ a, b }) => Math.hypot(b.x - a.x, b.y - a.y) >= 48)
    .map(({ edge, a, b }) => ({
      edge,
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
    }));
});

const gridLines = computed(() => {
  if (!selectedScreenQuad.value || mode.value !== "perspective") return [];
  return perspectiveGridLines(selectedScreenQuad.value, 3);
});

function normalizeDeg(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (Object.is(d, -0)) d = 0;
  return d;
}

function toScreen(pt: Point): Point {
  if (!naturalWidth.value || !naturalHeight.value) return { x: 0, y: 0 };
  return {
    x: (pt.x / naturalWidth.value) * displayW.value,
    y: (pt.y / naturalHeight.value) * displayH.value,
  };
}

function toScreenQuad(quad: Quad): Quad {
  return [toScreen(quad[0]), toScreen(quad[1]), toScreen(quad[2]), toScreen(quad[3])];
}

function toImage(pt: Point): Point {
  if (!displayW.value || !displayH.value) return { x: 0, y: 0 };
  return {
    x: (pt.x / displayW.value) * naturalWidth.value,
    y: (pt.y / displayH.value) * naturalHeight.value,
  };
}

function quadPointsAttr(quad: Quad): string {
  return quad.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}

function ensureTextures(): Promise<Record<PieceId, PieceTexture>> {
  const key = textureCacheKey(props.work.couplet, props.work.style, 16);
  if (textures.value && currentTexKey === key) {
    return Promise.resolve(textures.value);
  }
  if (texturePromise && currentTexKey === key) {
    return texturePromise;
  }
  currentTexKey = key;
  buildingTextures.value = true;
  const targetKey = key;
  const promise = renderAllPieceTextures(props.work.couplet, props.work.style, 16)
    .then((result) => {
      if (currentTexKey === targetKey) {
        textures.value = result;
        compositor.clearCache();
        scheduleRender();
      }
      return result;
    })
    .finally(() => {
      if (currentTexKey === targetKey) {
        buildingTextures.value = false;
        texturePromise = null;
      }
    });
  texturePromise = promise;
  return promise;
}

function syncCanvasSize() {
  const stage = stageEl.value;
  const canvas = canvasEl.value;
  const img = photoImg.value;
  if (!stage || !canvas || !img) return;

  const rect = stage.getBoundingClientRect();
  const pad = window.innerWidth <= 860 ? 16 : 36;
  const availW = Math.max(120, rect.width - pad);
  const availH = Math.max(120, rect.height - pad);
  const fit = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
  displayW.value = Math.max(1, Math.round(img.naturalWidth * fit));
  displayH.value = Math.max(1, Math.round(img.naturalHeight * fit));

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scaleBack = Math.min(1, 1600 / Math.max(1, displayW.value * dpr, displayH.value * dpr));
  const targetW = Math.max(1, Math.min(img.naturalWidth, Math.round(displayW.value * dpr * scaleBack)));
  const targetH = Math.max(1, Math.min(img.naturalHeight, Math.round(displayH.value * dpr * scaleBack)));

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const nextBgKey = `${photoUrl.value}|${targetW}x${targetH}`;
  if (bgCacheKey !== nextBgKey) {
    const tmp = document.createElement("canvas");
    tmp.width = targetW;
    tmp.height = targetH;
    const tctx = tmp.getContext("2d", { willReadFrequently: true });
    if (tctx) {
      tctx.drawImage(img, 0, 0, targetW, targetH);
      try {
        bgPixels = tctx.getImageData(0, 0, targetW, targetH).data;
      } catch {
        bgPixels = null;
      }
    } else {
      bgPixels = null;
    }
    bgCacheKey = nextBgKey;
    compositor.clearCache();
  }

  scheduleRender();
}

function scheduleRender() {
  if (typeof window === "undefined" || !isOpen.value) return;
  if (rafId) return;
  rafId = window.requestAnimationFrame(() => {
    rafId = 0;
    const canvas = canvasEl.value;
    const img = photoImg.value;
    const pls = placements.value;
    const tex = textures.value;
    const env = envModel.value;
    if (!canvas || !img || !pls || !tex || !env) return;
    compositor.renderPreview(canvas, img, bgPixels, pls, tex, env, effectiveEnvSettings.value);
    if (dragState?.kind === "perspective-corner") {
      drawLoupe();
    }
  });
}

function drawLoupe() {
  const loupe = loupeEl.value;
  const main = canvasEl.value;
  if (!loupe || !main || !dragState || dragState.kind !== "perspective-corner" || !placements.value) return;
  const lctx = loupe.getContext("2d");
  if (!lctx) return;

  const corner = placements.value[dragState.pieceId].corners[dragState.cornerIndex];
  const srcX = (corner.x / Math.max(1, naturalWidth.value)) * main.width;
  const srcY = (corner.y / Math.max(1, naturalHeight.value)) * main.height;
  const cssSize = 88;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxSize = Math.round(cssSize * dpr);
  if (loupe.width !== pxSize || loupe.height !== pxSize) {
    loupe.width = pxSize;
    loupe.height = pxSize;
  }

  const ratioX = main.width / Math.max(1, displayW.value);
  const ratioY = main.height / Math.max(1, displayH.value);
  const sampleW = (cssSize * 0.5) * ratioX;
  const sampleH = (cssSize * 0.5) * ratioY;

  lctx.save();
  lctx.clearRect(0, 0, pxSize, pxSize);
  lctx.fillStyle = "#1c1815";
  lctx.fillRect(0, 0, pxSize, pxSize);
  lctx.drawImage(
    main,
    srcX - sampleW * 0.5,
    srcY - sampleH * 0.5,
    sampleW,
    sampleH,
    0,
    0,
    pxSize,
    pxSize,
  );
  // Crisp center crosshair
  const mid = pxSize * 0.5;
  lctx.strokeStyle = "rgba(255,255,255,0.9)";
  lctx.lineWidth = Math.max(1, dpr * 2);
  lctx.beginPath();
  lctx.moveTo(mid - 9 * dpr, mid);
  lctx.lineTo(mid + 9 * dpr, mid);
  lctx.moveTo(mid, mid - 9 * dpr);
  lctx.lineTo(mid, mid + 9 * dpr);
  lctx.stroke();

  lctx.strokeStyle = "#b33023";
  lctx.lineWidth = Math.max(1, dpr);
  lctx.beginPath();
  lctx.moveTo(mid - 8 * dpr, mid);
  lctx.lineTo(mid + 8 * dpr, mid);
  lctx.moveTo(mid, mid - 8 * dpr);
  lctx.lineTo(mid, mid + 8 * dpr);
  lctx.stroke();
  lctx.restore();
}

type DragState =
  | {
    kind: "move";
    pointerId: number;
    pieceId: PieceId;
    startPointerImg: Point;
    startQuad: Quad;
    snapshot: Record<PieceId, PiecePlacement>;
    changed: boolean;
  }
  | {
    kind: "corner-scale";
    pointerId: number;
    pieceId: PieceId;
    center: Point;
    startDist: number;
    startQuad: Quad;
    snapshot: Record<PieceId, PiecePlacement>;
    changed: boolean;
  }
  | {
    kind: "edge-stretch";
    pointerId: number;
    pieceId: PieceId;
    edge: EdgeHandle;
    startQuad: Quad;
    snapshot: Record<PieceId, PiecePlacement>;
    changed: boolean;
  }
  | {
    kind: "rotate";
    pointerId: number;
    pieceId: PieceId;
    center: Point;
    startPointerAngle: number;
    startAngleDeg: number;
    startQuad: Quad;
    snapshot: Record<PieceId, PiecePlacement>;
    changed: boolean;
  }
  | {
    kind: "perspective-corner";
    pointerId: number;
    pieceId: PieceId;
    cornerIndex: 0 | 1 | 2 | 3;
    startQuad: Quad;
    snapshot: Record<PieceId, PiecePlacement>;
    changed: boolean;
  };

let dragState: DragState | null = null;
let sliderSnapshot: Record<PieceId, PiecePlacement> | null = null;
let sliderChanged = false;

function getPointerCoords(event: PointerEvent): { sp: Point; ip: Point } | null {
  const svg = gizmoEl.value;
  if (!svg) return null;
  const rect = svg.getBoundingClientRect();
  const sp = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  return { sp, ip: toImage(sp) };
}

function hitTestPiece(ip: Point): PieceId | null {
  if (!placements.value) return null;
  for (let i = PIECE_STACK_ORDER.length - 1; i >= 0; i--) {
    const id = PIECE_STACK_ORDER[i]!;
    const piece = placements.value[id];
    if (piece.visible && pointInQuad(piece.corners, ip)) return id;
  }
  return null;
}

function onGizmoPointerDown(event: PointerEvent) {
  if (event.button !== 0 || !placements.value || !gizmoEl.value) return;
  const coords = getPointerCoords(event);
  if (!coords) return;
  const { sp, ip } = coords;

  const selId = selectedPiece.value;
  const selPiece = selId ? placements.value[selId] : null;
  const snapshot = clonePlacements(placements.value);

  if (selPiece && selPiece.visible) {
    const sq = toScreenQuad(selPiece.corners);
    if (mode.value === "perspective") {
      for (let i = 0; i < 4; i++) {
        const c = sq[i]!;
        if (Math.hypot(sp.x - c.x, sp.y - c.y) <= 22) {
          dragState = {
            kind: "perspective-corner",
            pointerId: event.pointerId,
            pieceId: selPiece.id,
            cornerIndex: i as 0 | 1 | 2 | 3,
            startQuad: selPiece.corners.map(p => ({ ...p })) as Quad,
            snapshot,
            changed: false,
          };
          gizmoEl.value.setPointerCapture(event.pointerId);
          updateLoupePosition(sp);
          nextTick(drawLoupe);
          return;
        }
      }
    } else {
      const rh = getRotationHandlePoint(sq, 28);
      if (Math.hypot(sp.x - rh.x, sp.y - rh.y) <= 18) {
        const center = quadCentroid(selPiece.corners);
        dragState = {
          kind: "rotate",
          pointerId: event.pointerId,
          pieceId: selPiece.id,
          center,
          startPointerAngle: Math.atan2(ip.y - center.y, ip.x - center.x),
          startAngleDeg: quadAngleDeg(selPiece.corners),
          startQuad: selPiece.corners.map(p => ({ ...p })) as Quad,
          snapshot,
          changed: false,
        };
        liveAngle.value = normalizeDeg(Math.round(dragState.startAngleDeg));
        gizmoEl.value.setPointerCapture(event.pointerId);
        return;
      }

      for (let i = 0; i < 4; i++) {
        const c = sq[i]!;
        if (Math.hypot(sp.x - c.x, sp.y - c.y) <= 16) {
          const center = quadCentroid(selPiece.corners);
          dragState = {
            kind: "corner-scale",
            pointerId: event.pointerId,
            pieceId: selPiece.id,
            center,
            startDist: Math.max(12, Math.hypot(ip.x - center.x, ip.y - center.y)),
            startQuad: selPiece.corners.map(p => ({ ...p })) as Quad,
            snapshot,
            changed: false,
          };
          gizmoEl.value.setPointerCapture(event.pointerId);
          return;
        }
      }

      for (const h of edgeHandles.value) {
        if (Math.hypot(sp.x - h.x, sp.y - h.y) <= 14) {
          dragState = {
            kind: "edge-stretch",
            pointerId: event.pointerId,
            pieceId: selPiece.id,
            edge: h.edge,
            startQuad: selPiece.corners.map(p => ({ ...p })) as Quad,
            snapshot,
            changed: false,
          };
          gizmoEl.value.setPointerCapture(event.pointerId);
          return;
        }
      }
    }
  }

  const hitId = hitTestPiece(ip);
  if (hitId) {
    selectedPiece.value = hitId;
    const hitPiece = placements.value[hitId];
    dragState = {
      kind: "move",
      pointerId: event.pointerId,
      pieceId: hitId,
      startPointerImg: ip,
      startQuad: hitPiece.corners.map(p => ({ ...p })) as Quad,
      snapshot,
      changed: false,
    };
    gizmoEl.value.setPointerCapture(event.pointerId);
  } else {
    selectedPiece.value = null;
  }
}

function updateLoupePosition(sp: Point) {
  const half = 44;
  const x = Math.max(half + 6, Math.min(displayW.value - half - 6, sp.x));
  const y = sp.y < 118 ? Math.min(displayH.value - half - 6, sp.y + 68) : sp.y - 68;
  loupePos.value = { x, y };
}

const SNAP_ANGLES = [-180, -135, -90, -45, 0, 45, 90, 135, 180];

function onGizmoPointerMove(event: PointerEvent) {
  const coords = getPointerCoords(event);
  if (!coords || !placements.value) return;
  const { sp, ip } = coords;

  if (!dragState) {
    hoveredPiece.value = hitTestPiece(ip);
    return;
  }
  if (dragState.pointerId !== event.pointerId) return;

  const piece = placements.value[dragState.pieceId];
  const minSide = Math.max(18, Math.min(naturalWidth.value, naturalHeight.value) * 0.025);

  if (dragState.kind === "move") {
    const dx = ip.x - dragState.startPointerImg.x;
    const dy = ip.y - dragState.startPointerImg.y;
    piece.corners = translateQuad(dragState.startQuad, dx, dy);
    dragState.changed = Math.hypot(dx, dy) > 0.5;
  } else if (dragState.kind === "corner-scale") {
    const dist = Math.hypot(ip.x - dragState.center.x, ip.y - dragState.center.y);
    const factor = dist / dragState.startDist;
    piece.corners = scaleQuad(dragState.startQuad, factor, dragState.center, minSide, Math.max(naturalWidth.value, naturalHeight.value) * 4);
    dragState.changed = true;
  } else if (dragState.kind === "edge-stretch") {
    piece.corners = stretchQuadEdge(dragState.startQuad, dragState.edge, ip, minSide);
    dragState.changed = true;
  } else if (dragState.kind === "rotate") {
    const curAngle = Math.atan2(ip.y - dragState.center.y, ip.x - dragState.center.x);
    const deltaDeg = ((curAngle - dragState.startPointerAngle) * 180) / Math.PI;
    let targetDeg = normalizeDeg(dragState.startAngleDeg + deltaDeg);
    if (event.shiftKey) {
      targetDeg = normalizeDeg(Math.round(targetDeg / 15) * 15);
    } else {
      for (const snap of SNAP_ANGLES) {
        if (Math.abs(targetDeg - snap) <= 4) {
          targetDeg = normalizeDeg(snap);
          break;
        }
      }
    }
    const snappedDeltaRad = ((targetDeg - dragState.startAngleDeg) * Math.PI) / 180;
    piece.corners = rotateQuad(dragState.startQuad, snappedDeltaRad, dragState.center);
    liveAngle.value = Math.round(targetDeg);
    dragState.changed = true;
  } else if (dragState.kind === "perspective-corner") {
    const clampedTarget: Point = {
      x: Math.max(-naturalWidth.value * 0.25, Math.min(naturalWidth.value * 1.25, ip.x)),
      y: Math.max(-naturalHeight.value * 0.25, Math.min(naturalHeight.value * 1.25, ip.y)),
    };
    const minArea = Math.max(40, (naturalWidth.value * naturalHeight.value) * 0.00025);
    piece.corners = clampCornerToConvex(
      dragState.startQuad,
      dragState.cornerIndex,
      clampedTarget,
      minArea,
      Math.max(8, minSide * 0.5),
    );
    dragState.changed = true;
    updateLoupePosition(sp);
  }

  scheduleRender();
}

function endDrag(pointerId?: number) {
  if (!dragState) return;
  if (pointerId !== undefined && dragState.pointerId !== pointerId) return;
  const finished = dragState;
  dragState = null;
  liveAngle.value = null;
  loupePos.value = null;
  if (finished.changed) {
    studio.recordSnapshot(finished.snapshot);
  }
}

function onGizmoPointerUp(event: PointerEvent) {
  endDrag(event.pointerId);
}

function onSliderStart() {
  if (!placements.value) return;
  sliderSnapshot = clonePlacements(placements.value);
  sliderChanged = false;
}

function onSliderEnd() {
  if (sliderSnapshot && sliderChanged) {
    studio.recordSnapshot(sliderSnapshot);
  }
  sliderSnapshot = null;
  sliderChanged = false;
}

function onScaleSlider(event: Event) {
  const piece = activePiece.value;
  if (!piece || !naturalWidth.value || !naturalHeight.value) return;
  const nextPct = Number((event.target as HTMLInputElement).value);
  const curPct = Math.max(1, quadScalePercent(piece.corners, piece.id, naturalWidth.value, naturalHeight.value));
  const minSide = Math.max(18, Math.min(naturalWidth.value, naturalHeight.value) * 0.025);
  piece.corners = scaleQuad(
    piece.corners,
    nextPct / curPct,
    undefined,
    minSide,
    Math.max(naturalWidth.value, naturalHeight.value) * 4,
  );
  sliderChanged = true;
  scheduleRender();
}

function onRotateSlider(event: Event) {
  const piece = activePiece.value;
  if (!piece) return;
  const nextDeg = Number((event.target as HTMLInputElement).value);
  const curDeg = quadAngleDeg(piece.corners);
  piece.corners = rotateQuad(piece.corners, ((nextDeg - curDeg) * Math.PI) / 180);
  sliderChanged = true;
  scheduleRender();
}

function resetAngle() {
  const piece = activePiece.value;
  if (!piece) return;
  studio.recordSnapshot();
  const targetDeg = DEFAULT_ANGLES_DEG[piece.id];
  const curDeg = quadAngleDeg(piece.corners);
  piece.corners = rotateQuad(piece.corners, ((targetDeg - curDeg) * Math.PI) / 180);
  scheduleRender();
}

function toggleVisibility(id: PieceId) {
  if (!placements.value) return;
  studio.recordSnapshot();
  placements.value[id].visible = !placements.value[id].visible;
  if (!placements.value[id].visible && selectedPiece.value === id) {
    selectedPiece.value = null;
  }
  scheduleRender();
}

function applyPreset(preset: LayoutPreset) {
  studio.applyPreset(preset, props.work.style.invertCouplet);
  scheduleRender();
}

function straightenSelected() {
  studio.resetSelectedPerspective();
  scheduleRender();
}

function doUndo() {
  studio.undo();
  scheduleRender();
}

function doRedo() {
  studio.redo();
  scheduleRender();
}

async function handleFile(file: File | undefined | null) {
  if (!file) return;
  try {
    await studio.loadPhotoFile(file, props.work.style.invertCouplet);
    await ensureTextures();
    await nextTick();
    syncCanvasSize();
    emit("notify", "已载入照片并匹配环境光线");
  } catch {
    emit("notify", "未能读取该图片，请换一张本地照片", true);
  }
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  void handleFile(file);
}

function onDrop(event: DragEvent) {
  dragOver.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) void handleFile(file);
}

function onPaste(event: ClipboardEvent) {
  if (!isOpen.value) return;
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) {
        event.preventDefault();
        void handleFile(file);
        return;
      }
    }
  }
}

function onKeydown(event: KeyboardEvent) {
  if (!isOpen.value) return;
  const target = event.target as HTMLElement | null;
  const isEditable = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
    if (hasPhoto.value) {
      event.preventDefault();
      if (event.shiftKey) doRedo();
      else doUndo();
    }
    return;
  }
  if (event.ctrlKey && event.key.toLowerCase() === "y") {
    if (hasPhoto.value) {
      event.preventDefault();
      doRedo();
    }
    return;
  }
  if (isEditable || !hasPhoto.value) return;

  if (event.key.toLowerCase() === "p" && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    mode.value = mode.value === "transform" ? "perspective" : "transform";
    return;
  }

  const piece = activePiece.value;
  if (!piece || !piece.visible) return;
  const stepScreen = event.shiftKey ? 10 : 1;
  const stepX = (stepScreen / Math.max(1, displayW.value)) * naturalWidth.value;
  const stepY = (stepScreen / Math.max(1, displayH.value)) * naturalHeight.value;

  let dx = 0;
  let dy = 0;
  if (event.key === "ArrowLeft") dx = -stepX;
  else if (event.key === "ArrowRight") dx = stepX;
  else if (event.key === "ArrowUp") dy = -stepY;
  else if (event.key === "ArrowDown") dy = stepY;
  else return;

  event.preventDefault();
  studio.recordSnapshot();
  piece.corners = translateQuad(piece.corners, dx, dy);
  scheduleRender();
}

function onDialogCancel(event: Event) {
  if (hasPhoto.value && selectedPiece.value !== null) {
    event.preventDefault();
    selectedPiece.value = null;
  }
}

function onBackdropClick() {
  if (dragState) return;
  dialog.value?.close();
}

function onDialogClose() {
  isOpen.value = false;
  comparing.value = false;
  endDrag();
}

function buildExportBlob(mimeType: "image/png" | "image/jpeg"): Promise<Blob> {
  const img = photoImg.value;
  const pls = placements.value;
  const env = envModel.value;
  if (!img || !pls || !env) {
    return Promise.reject(new Error("Missing scene data"));
  }
  const snapshotPlacements = clonePlacements(pls);
  const snapshotEnv: EnvironmentSettings = { ...envSettings.value };
  return ensureTextures().then(tex =>
    compositor.renderExportBlob(img, snapshotPlacements, tex, env, snapshotEnv, mimeType, 0.94),
  );
}

async function copyImage() {
  if (!hasPhoto.value) return;
  if (!navigator.clipboard?.write || !window.ClipboardItem) {
    emit("notify", "浏览器不支持复制图片，请用「保存图片」", true);
    return;
  }
  exporting.value = "copy";
  try {
    // Invoke clipboard.write synchronously inside the click gesture for Safari compatibility.
    await navigator.clipboard.write([new ClipboardItem({ "image/png": buildExportBlob("image/png") })]);
    emit("notify", "实景春联图片已复制");
    useTrackEvent("share", { method: "copy", content_type: "scene_image" });
  } catch {
    emit("notify", "图片复制失败，请试试保存图片", true);
  } finally {
    exporting.value = null;
  }
}

async function downloadImage() {
  if (!hasPhoto.value) return;
  exporting.value = "download";
  try {
    const mime = exportFormat.value;
    const blob = await buildExportBlob(mime);
    const ext = mime === "image/png" ? "png" : "jpg";
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${props.work.couplet.banner}_实景春联.${ext}`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    emit("notify", "已开始下载实景春联");
    useTrackEvent("share", { method: "download", content_type: "scene_image" });
  } catch {
    emit("notify", "图片保存失败，请稍后重试", true);
  } finally {
    exporting.value = null;
  }
}

function show() {
  isOpen.value = true;
  dialog.value?.showModal();
  void ensureTextures();
  nextTick(() => {
    attachResizeObserver();
    syncCanvasSize();
  });
}

function attachResizeObserver() {
  if (typeof ResizeObserver === "undefined") return;
  resizeObserver?.disconnect();
  if (!stageEl.value) return;
  resizeObserver = new ResizeObserver(() => {
    if (isOpen.value) syncCanvasSize();
  });
  resizeObserver.observe(stageEl.value);
}

watch(stageEl, () => {
  if (isOpen.value) {
    attachResizeObserver();
    syncCanvasSize();
  }
});

watch(
  () => props.work,
  () => {
    if (isOpen.value) void ensureTextures();
  },
  { deep: true },
);

watch(
  [envSettings, comparing, mode],
  () => {
    scheduleRender();
  },
  { deep: true },
);

watch(isOpen, (open) => {
  if (typeof window === "undefined") return;
  if (open) {
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKeydown);
  } else {
    window.removeEventListener("paste", onPaste);
    window.removeEventListener("keydown", onKeydown);
  }
});

onBeforeUnmount(() => {
  if (rafId) window.cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
  window.removeEventListener("paste", onPaste);
  window.removeEventListener("keydown", onKeydown);
  studio.dispose();
});

defineExpose({ show });
</script>

<template>
  <dialog
    ref="dialog"
    class="scene-dialog"
    aria-labelledby="scene-title"
    @cancel="onDialogCancel"
    @close="onDialogClose"
    @click.self="onBackdropClick"
  >
    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      class="sr-only"
      @change="onFileChange"
    />

    <header class="scene-header">
      <div class="header-left">
        <h2 id="scene-title">实景试贴</h2>
        <span v-if="hasPhoto" class="photo-meta" :title="photoName">
          {{ photoName }} · {{ naturalWidth }}×{{ naturalHeight }}
        </span>
      </div>

      <div v-if="hasPhoto" class="header-center">
        <div class="segmented" role="group" aria-label="编辑模式">
          <button
            type="button"
            :aria-pressed="mode === 'transform'"
            @click="mode = 'transform'"
          >
            <Icon name="tabler:transform" />常规变换
          </button>
          <button
            type="button"
            :aria-pressed="mode === 'perspective'"
            @click="mode = 'perspective'"
          >
            <Icon name="tabler:perspective" />四角透视
          </button>
        </div>

        <div class="history-btns">
          <button
            type="button"
            class="icon-action"
            aria-label="撤销"
            title="撤销 (Ctrl/Cmd+Z)"
            :disabled="!canUndo"
            @click="doUndo"
          >
            <Icon name="tabler:arrow-back-up" />
          </button>
          <button
            type="button"
            class="icon-action"
            aria-label="重做"
            title="重做 (Ctrl/Cmd+Shift+Z)"
            :disabled="!canRedo"
            @click="doRedo"
          >
            <Icon name="tabler:arrow-forward-up" />
          </button>
        </div>
      </div>

      <div class="header-right">
        <button
          v-if="hasPhoto"
          type="button"
          class="ui-action change-photo"
          :disabled="loadingPhoto"
          @click="fileInput?.click()"
        >
          <Icon name="tabler:photo-up" />换照片
        </button>
        <button
          type="button"
          class="icon-action"
          aria-label="关闭实景试贴"
          @click="dialog?.close()"
        >
          <Icon name="tabler:x" />
        </button>
      </div>
    </header>

    <div
      class="scene-body"
      :class="{ empty: !hasPhoto }"
      @dragover.prevent="dragOver = true"
      @dragleave.self="dragOver = false"
      @drop.prevent="onDrop"
    >
      <div v-if="!hasPhoto" class="dropzone" :class="{ active: dragOver }">
        <button
          type="button"
          class="drop-card"
          :disabled="loadingPhoto"
          @click="fileInput?.click()"
        >
          <span class="drop-icon">
            <Icon v-if="loadingPhoto" name="tabler:loader-2" class="spinning" />
            <Icon v-else name="tabler:photo-plus" />
          </span>
          <strong>选择一张大门、房门或工位实景图</strong>
          <span>点击选取、拖放图片到此处，或直接粘贴截图</span>
          <small>照片仅在浏览器本地处理，不会上传服务器</small>
        </button>
      </div>

      <template v-else>
        <section ref="stageEl" class="stage" aria-label="实景预览画布" :class="{ 'drag-over': dragOver }">
          <div
            class="stage-frame"
            :style="{ width: displayW + 'px', height: displayH + 'px' }"
          >
            <canvas ref="canvasEl" class="stage-canvas" />

            <svg
              ref="gizmoEl"
              class="gizmo"
              :viewBox="`0 0 ${Math.max(1, displayW)} ${Math.max(1, displayH)}`"
              @pointerdown="onGizmoPointerDown"
              @pointermove="onGizmoPointerMove"
              @pointerup="onGizmoPointerUp"
              @pointercancel="onGizmoPointerUp"
              @pointerleave="hoveredPiece = null"
            >
              <g v-if="hoveredScreenQuad && hoveredPiece" class="hover-outline" pointer-events="none">
                <polygon :points="quadPointsAttr(hoveredScreenQuad)" class="hover-halo" />
                <polygon :points="quadPointsAttr(hoveredScreenQuad)" class="hover-line" />
                <g v-if="hoveredLabelPos" :transform="`translate(${hoveredLabelPos.x}, ${hoveredLabelPos.y})`">
                  <rect x="-20" y="-10" width="40" height="20" rx="5" class="tag-bg" />
                  <text text-anchor="middle" dominant-baseline="central" class="tag-text">
                    {{ fieldLabels[hoveredPiece] }}
                  </text>
                </g>
              </g>

              <g v-if="selectedScreenQuad" pointer-events="none">
                <polygon :points="quadPointsAttr(selectedScreenQuad)" class="outline-halo" />
                <polygon :points="quadPointsAttr(selectedScreenQuad)" class="outline-line" />

                <template v-if="mode === 'perspective'">
                  <line
                    v-for="(seg, idx) in gridLines"
                    :key="idx"
                    :x1="seg[0].x"
                    :y1="seg[0].y"
                    :x2="seg[1].x"
                    :y2="seg[1].y"
                    class="grid-line"
                  />
                  <g
                    v-for="(pt, idx) in selectedScreenQuad"
                    :key="idx"
                    class="pin-handle"
                  >
                    <circle :cx="pt.x" :cy="pt.y" r="10" class="pin-outer" />
                    <circle :cx="pt.x" :cy="pt.y" r="4.5" class="pin-inner" />
                  </g>
                </template>

                <template v-else>
                  <line
                    v-if="topEdgeMid && rotHandle"
                    :x1="topEdgeMid.x"
                    :y1="topEdgeMid.y"
                    :x2="rotHandle.x"
                    :y2="rotHandle.y"
                    class="stem-halo"
                  />
                  <line
                    v-if="topEdgeMid && rotHandle"
                    :x1="topEdgeMid.x"
                    :y1="topEdgeMid.y"
                    :x2="rotHandle.x"
                    :y2="rotHandle.y"
                    class="stem-line"
                  />
                  <circle
                    v-for="h in edgeHandles"
                    :key="h.edge"
                    :cx="h.x"
                    :cy="h.y"
                    r="5.5"
                    class="edge-handle"
                  />
                  <circle
                    v-for="(pt, idx) in selectedScreenQuad"
                    :key="idx"
                    :cx="pt.x"
                    :cy="pt.y"
                    r="6.5"
                    class="corner-handle"
                  />
                  <g v-if="rotHandle">
                    <circle :cx="rotHandle.x" :cy="rotHandle.y" r="8" class="rot-handle" />
                    <circle :cx="rotHandle.x" :cy="rotHandle.y" r="2.5" class="rot-dot" />
                    <g v-if="liveAngle !== null" :transform="`translate(${rotHandle.x}, ${Math.max(18, rotHandle.y - 24)})`">
                      <rect x="-24" y="-11" width="48" height="22" rx="6" class="angle-pill" />
                      <text text-anchor="middle" dominant-baseline="central" class="angle-text">
                        {{ liveAngle }}°
                      </text>
                    </g>
                  </g>
                </template>
              </g>
            </svg>

            <canvas
              v-show="loupePos !== null"
              ref="loupeEl"
              class="loupe"
              :style="loupePos ? { left: loupePos.x + 'px', top: loupePos.y + 'px' } : undefined"
              aria-hidden="true"
            />
          </div>

          <div v-if="buildingTextures" class="stage-chip" role="status">
            <Icon name="tabler:loader-2" class="spinning" />正在渲染春联笔墨…
          </div>
          <div v-else-if="comparing" class="stage-chip">
            原色对比中（未匹配环境光）
          </div>
          <div v-else-if="mode === 'perspective'" class="stage-tip">
            拖动四个角点对齐门框或墙面透视，按 P 切回常规变换
          </div>
        </section>

        <aside class="inspector" aria-label="调整面板">
          <section class="group">
            <h3>春联部件</h3>
            <div class="piece-grid">
              <div
                v-for="id in pieceOrderUI"
                :key="id"
                class="piece-cell"
                :class="{
                  active: selectedPiece === id,
                  hidden: placements && !placements[id].visible,
                }"
              >
                <button
                  type="button"
                  class="piece-select"
                  :aria-pressed="selectedPiece === id"
                  @click="placements && !placements[id].visible ? toggleVisibility(id) : (selectedPiece = id)"
                >
                  {{ fieldLabels[id] }}
                </button>
                <button
                  type="button"
                  class="piece-eye"
                  :aria-label="placements?.[id].visible ? `隐藏${fieldLabels[id]}` : `显示${fieldLabels[id]}`"
                  :title="placements?.[id].visible ? '隐藏' : '显示'"
                  @click="toggleVisibility(id)"
                >
                  <Icon :name="placements?.[id].visible ? 'tabler:eye' : 'tabler:eye-off'" />
                </button>
              </div>
            </div>

            <div class="preset-row">
              <button type="button" class="mini-btn" @click="applyPreset('door')">
                <Icon name="tabler:door" />大门
              </button>
              <button type="button" class="mini-btn" @click="applyPreset('desk')">
                <Icon name="tabler:device-desktop" />工位
              </button>
              <button
                type="button"
                class="mini-btn"
                :disabled="!activePiece"
                @click="straightenSelected"
              >
                <Icon name="tabler:restore" />拉直透视
              </button>
            </div>

            <div v-if="activePiece && activePiece.visible" class="sliders">
              <label class="slider-row">
                <span class="slider-head">
                  <span>缩放</span>
                  <output>{{ selectedScalePct }}%</output>
                </span>
                <input
                  type="range"
                  min="15"
                  max="250"
                  step="1"
                  :value="selectedScalePct"
                  @pointerdown="onSliderStart"
                  @focus="onSliderStart"
                  @input="onScaleSlider"
                  @change="onSliderEnd"
                />
              </label>

              <label class="slider-row">
                <span class="slider-head">
                  <span>旋转</span>
                  <span class="angle-meta">
                    <output>{{ selectedAngleDeg }}°</output>
                    <button
                      type="button"
                      class="reset-link"
                      title="恢复默认角度"
                      aria-label="恢复默认角度"
                      @click="resetAngle"
                    >
                      <Icon name="tabler:refresh" />
                    </button>
                  </span>
                </span>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  :value="selectedAngleDeg"
                  @pointerdown="onSliderStart"
                  @focus="onSliderStart"
                  @input="onRotateSlider"
                  @change="onSliderEnd"
                />
              </label>
            </div>
            <p v-else class="hint">点击画面中的春联部件，或从上方选中后调整大小与角度。</p>
          </section>

          <section class="group">
            <div class="group-head">
              <h3>环境融合</h3>
              <label class="switch-wrap">
                <span class="sr-only">自动匹配环境</span>
                <input v-model="envSettings.enabled" role="switch" type="checkbox" class="switch" />
              </label>
            </div>

            <div v-if="envModel" class="env-badge">
              <Icon name="tabler:sparkles" />
              <span>{{ envModel.summaryLabel }}</span>
            </div>

            <div class="sliders" :class="{ muted: !envSettings.enabled }">
              <label class="slider-row">
                <span class="slider-head">
                  <span>融合强度</span>
                  <output>{{ Math.round(envSettings.strength * 100) }}%</output>
                </span>
                <input
                  v-model.number="envSettings.strength"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  :disabled="!envSettings.enabled"
                />
              </label>

              <label class="slider-row">
                <span class="slider-head">
                  <span>明度微调</span>
                  <output>{{ envSettings.brightnessOffset >= 0 ? '+' : '' }}{{ Math.round(envSettings.brightnessOffset * 100) }}%</output>
                </span>
                <input
                  v-model.number="envSettings.brightnessOffset"
                  type="range"
                  min="-0.5"
                  max="0.5"
                  step="0.01"
                  :disabled="!envSettings.enabled"
                />
              </label>

              <label class="slider-row">
                <span class="slider-head">
                  <span>环境色温</span>
                  <output>{{ Math.round(envSettings.colorMatch * 100) }}%</output>
                </span>
                <input
                  v-model.number="envSettings.colorMatch"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  :disabled="!envSettings.enabled"
                />
              </label>

              <label class="slider-row">
                <span class="slider-head">
                  <span>阴影与质感</span>
                  <output>{{ Math.round(envSettings.surfaceRelief * 100) }}%</output>
                </span>
                <input
                  v-model.number="envSettings.surfaceRelief"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  :disabled="!envSettings.enabled"
                />
              </label>
            </div>

            <button
              type="button"
              class="compare-btn"
              :class="{ active: comparing }"
              @pointerdown="comparing = true"
              @pointerup="comparing = false"
              @pointercancel="comparing = false"
              @pointerleave="comparing = false"
              @keydown.space.prevent="comparing = true"
              @keyup.space="comparing = false"
            >
              <Icon name="tabler:contrast" />
              {{ comparing ? "松开恢复融合效果" : "按住对比原图" }}
            </button>
          </section>

          <section class="group export-group">
            <div class="group-head">
              <h3>导出保存</h3>
              <div class="segmented format-toggle" role="group" aria-label="保存格式">
                <button
                  type="button"
                  :aria-pressed="exportFormat === 'image/jpeg'"
                  @click="exportFormat = 'image/jpeg'"
                >JPG</button>
                <button
                  type="button"
                  :aria-pressed="exportFormat === 'image/png'"
                  @click="exportFormat = 'image/png'"
                >PNG</button>
              </div>
            </div>

            <div class="export-actions">
              <Button
                soft
                type="button"
                class="copy-btn"
                :loading="exporting === 'copy'"
                :disabled="exporting === 'download'"
                @click="copyImage"
              >
                <template #icon><Icon name="tabler:copy" /></template>
                复制图片
              </Button>
              <Button
                type="button"
                :loading="exporting === 'download'"
                :disabled="exporting === 'copy'"
                @click="downloadImage"
              >
                <template #icon><Icon name="tabler:download" /></template>
                保存图片
              </Button>
            </div>
          </section>
        </aside>
      </template>
    </div>
  </dialog>
</template>

<style scoped>
dialog.scene-dialog {
  width: min(1260px, 95vw);
  max-width: none;
  height: min(860px, 92dvh);
  max-height: 92dvh;
  padding: 0;
  overflow: hidden;
  border-radius: 18px;
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--border);
}

dialog.scene-dialog[open] {
  display: flex;
  flex-direction: column;
}

.scene-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  flex-shrink: 0;
}

.header-left,
.header-center,
.header-right,
.history-btns {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

h2 {
  font: 26px/1.15 var(--kai);
  white-space: nowrap;
}

.photo-meta {
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
  font-variant-numeric: tabular-nums;
}

.segmented {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  border-radius: 9px;
  background: var(--wash);
  border: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
}

.segmented button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  font-size: 13px;
  color: var(--muted);
  border-radius: 6px;
  white-space: nowrap;
}

.segmented button[aria-pressed="true"] {
  background: var(--field);
  color: var(--accent);
  font-weight: 600;
  box-shadow: 0 1px 4px #321e0b1a;
}

.change-photo {
  padding: 0 10px;
  font-size: 13px;
  min-height: 36px;
}

.scene-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  background: var(--paper);
}

.scene-body.empty {
  grid-template-columns: minmax(0, 1fr);
}

.dropzone {
  display: grid;
  place-items: center;
  padding: 28px;
  background: var(--paper);
}

.drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: min(560px, 100%);
  min-height: 320px;
  padding: 32px 24px;
  border-radius: 16px;
  border: 1.5px dashed color-mix(in srgb, var(--border) 95%, var(--muted));
  background: var(--surface);
  color: var(--ink);
  text-align: center;
  transition: border-color var(--fast), background-color var(--fast), transform var(--fast);
}

.drop-card:hover:not(:disabled),
.dropzone.active .drop-card {
  border-color: var(--accent);
  background: var(--accent-wash);
}

.drop-icon {
  display: grid;
  place-items: center;
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: var(--accent-wash);
  color: var(--accent);
  font-size: 28px;
  margin-bottom: 4px;
}

.drop-card strong {
  font: 24px/1.3 var(--kai);
}

.drop-card span {
  font-size: 14px;
  color: var(--muted);
}

.drop-card small {
  font-size: 12px;
  color: var(--light-ink);
  margin-top: 6px;
}

.stage {
  position: relative;
  display: grid;
  place-items: center;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background:
    radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--wash) 55%, transparent), transparent 72%),
    var(--paper);
}

.stage.drag-over::after {
  content: "松开即可替换照片";
  position: absolute;
  inset: 12px;
  display: grid;
  place-items: center;
  border: 2px dashed var(--accent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--surface) 82%, transparent);
  color: var(--accent);
  font-size: 16px;
  font-weight: 600;
  pointer-events: none;
}

.stage-frame {
  position: relative;
  border-radius: 6px;
  box-shadow: 0 12px 36px -14px rgba(34, 22, 12, 0.32);
  user-select: none;
}

.stage-canvas {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 6px;
}

.gizmo {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  touch-action: none;
  cursor: move;
}

.hover-halo {
  fill: none;
  stroke: rgba(255, 255, 255, 0.72);
  stroke-width: 3;
  stroke-dasharray: 5 4;
}

.hover-line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.5;
  stroke-dasharray: 5 4;
}

.tag-bg {
  fill: rgba(28, 20, 16, 0.8);
}

.tag-text {
  fill: #fffdf8;
  font-size: 11px;
  font-weight: 500;
}

.outline-halo,
.stem-halo {
  fill: none;
  stroke: rgba(255, 255, 255, 0.9);
  stroke-width: 3.5;
}

.outline-line,
.stem-line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.6;
}

.grid-line {
  stroke: rgba(255, 255, 255, 0.72);
  stroke-width: 1;
  stroke-dasharray: 4 3;
}

.corner-handle,
.edge-handle,
.rot-handle {
  fill: #fffdf8;
  stroke: var(--accent);
  stroke-width: 2;
}

.rot-dot {
  fill: var(--accent);
}

.pin-outer {
  fill: #fffdf8;
  stroke: var(--accent);
  stroke-width: 2.2;
}

.pin-inner {
  fill: var(--accent);
}

.angle-pill {
  fill: var(--ink);
}

.angle-text {
  fill: var(--surface);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.loupe {
  position: absolute;
  width: 88px;
  height: 88px;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  border: 2.5px solid #fffdf8;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35), 0 0 0 1.5px var(--accent);
  pointer-events: none;
  z-index: 4;
}

.stage-chip,
.stage-tip {
  position: absolute;
  left: 50%;
  bottom: 14px;
  translate: -50% 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 13px;
  border-radius: 99px;
  font-size: 12px;
  pointer-events: none;
  white-space: nowrap;
  max-width: calc(100% - 24px);
  overflow: hidden;
  text-overflow: ellipsis;
}

.stage-chip {
  background: color-mix(in srgb, var(--ink) 88%, transparent);
  color: var(--surface);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
}

.stage-tip {
  background: color-mix(in srgb, var(--surface) 90%, transparent);
  color: var(--muted);
  border: 1px solid var(--border);
}

.inspector {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--surface);
  border-left: 1px solid var(--border);
  padding: 16px;
  gap: 18px;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.group + .group {
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

.group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

h3 {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.piece-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.piece-cell {
  display: flex;
  align-items: center;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--field);
  overflow: hidden;
  transition: border-color var(--fast), background-color var(--fast);
}

.piece-cell.active {
  border-color: var(--accent);
  background: var(--accent-wash);
}

.piece-cell.hidden {
  opacity: 0.56;
}

.piece-select {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding-left: 10px;
  text-align: left;
  font-size: 13px;
  font-weight: 500;
}

.piece-cell.active .piece-select {
  color: var(--accent);
  font-weight: 600;
}

.piece-eye {
  display: grid;
  place-items: center;
  width: 32px;
  height: 36px;
  color: var(--muted);
  font-size: 15px;
}

.piece-eye:hover {
  color: var(--accent);
}

.preset-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.mini-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 34px;
  border-radius: 7px;
  background: var(--wash);
  color: var(--ink);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.mini-btn:hover:not(:disabled) {
  background: var(--accent-wash);
  color: var(--accent);
}

.env-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  padding: 5px 10px;
  border-radius: 99px;
  background: var(--accent-wash);
  color: var(--accent);
  font-size: 12px;
  font-weight: 500;
}

.sliders {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sliders.muted {
  opacity: 0.48;
}

.slider-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 13px;
}

.slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--muted);
}

.slider-head output {
  color: var(--ink);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.angle-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.reset-link {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  color: var(--muted);
  font-size: 13px;
}

.reset-link:hover {
  color: var(--accent);
  background: var(--accent-wash);
}

input[type="range"] {
  width: 100%;
  accent-color: var(--button);
  cursor: pointer;
  margin: 0;
}

.hint {
  font-size: 12px;
  line-height: 1.5;
  color: var(--muted);
}

.switch-wrap {
  display: inline-flex;
  align-items: center;
  cursor: pointer;
}

.switch {
  appearance: none;
  width: 39px;
  height: 23px;
  padding: 3px;
  border-radius: 99px;
  background: color-mix(in srgb, var(--muted) 28%, var(--field));
  cursor: pointer;
  transition: background-color 180ms;
}

.switch:checked {
  background: var(--button);
}

.switch::before {
  content: "";
  display: block;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: white;
  box-shadow: 0 1px 3px #30140833;
  transition: transform 250ms var(--ease);
}

.switch:checked::before {
  transform: translateX(16px);
}

.compare-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--field);
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
  user-select: none;
  touch-action: none;
}

.compare-btn.active {
  border-color: var(--accent);
  background: var(--accent-wash);
  color: var(--accent);
}

.export-group {
  margin-top: auto;
}

.format-toggle button {
  height: 26px;
  padding: 0 10px;
  font-size: 12px;
}

.export-actions {
  display: grid;
  grid-template-columns: 0.9fr 1.1fr;
  gap: 8px;
}

.export-actions :deep(.action-button) {
  height: 44px;
  font-size: 14px;
  letter-spacing: 0.04em;
}

.copy-btn {
  font-size: 14px;
}

@media (max-width: 860px) {
  dialog.scene-dialog {
    width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
    border: none;
  }

  .scene-header {
    flex-wrap: wrap;
    padding: 10px 12px;
    gap: 8px;
  }

  .header-left {
    order: 1;
  }

  .header-right {
    order: 2;
    margin-left: auto;
  }

  .header-center {
    order: 3;
    width: 100%;
    justify-content: space-between;
  }

  .photo-meta {
    display: none;
  }

  .scene-body {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(48dvh, 1fr) auto;
    overflow-y: auto;
  }

  .stage {
    min-height: 44dvh;
  }

  .inspector {
    border-left: none;
    border-top: 1px solid var(--border);
    overflow-y: visible;
    padding-bottom: calc(20px + env(safe-area-inset-bottom));
  }

  .export-group {
    margin-top: 0;
  }

  .stage-tip {
    display: none;
  }
}
</style>
