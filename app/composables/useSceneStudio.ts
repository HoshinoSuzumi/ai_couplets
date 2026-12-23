import {
  analyzeSceneEnvironment,
  DEFAULT_ENVIRONMENT_SETTINGS,
  type EnvironmentSettings,
  type SceneEnvironmentModel,
} from "~/utils/sceneEnvironment";
import {
  clonePlacements,
  createPresetLayout,
  straightenQuad,
  type LayoutPreset,
  type PieceId,
  type PiecePlacement,
  type TransformMode,
} from "~/utils/sceneGeometry";

const HISTORY_LIMIT = 30;

function decodeImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = async () => {
      try {
        if ("decode" in img) await img.decode();
      } catch {
        // Fallback when decode() rejects on already-loaded images in older browsers.
      }
      if (!img.naturalWidth || !img.naturalHeight) {
        reject(new Error("Invalid image dimensions"));
        return;
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = url;
  });
}

export function useSceneStudio() {
  const photoUrl = ref<string | null>(null);
  const photoName = ref("");
  const photoImg = shallowRef<HTMLImageElement | null>(null);
  const naturalWidth = ref(0);
  const naturalHeight = ref(0);
  const loadingPhoto = ref(false);

  const envModel = shallowRef<SceneEnvironmentModel | null>(null);
  const envSettings = ref<EnvironmentSettings>({ ...DEFAULT_ENVIRONMENT_SETTINGS });

  const placements = ref<Record<PieceId, PiecePlacement> | null>(null);
  const selectedPiece = ref<PieceId | null>("upperLine");
  const mode = ref<TransformMode>("transform");
  const exportFormat = ref<"image/jpeg" | "image/png">("image/jpeg");

  const past = ref<Array<Record<PieceId, PiecePlacement>>>([]);
  const future = ref<Array<Record<PieceId, PiecePlacement>>>([]);

  const canUndo = computed(() => past.value.length > 0);
  const canRedo = computed(() => future.value.length > 0);

  function recordSnapshot(snapshot?: Record<PieceId, PiecePlacement> | null) {
    const source = snapshot ?? placements.value;
    if (!source) return;
    past.value = [...past.value.slice(-(HISTORY_LIMIT - 1)), clonePlacements(source)];
    future.value = [];
  }

  function undo() {
    if (!placements.value || past.value.length === 0) return;
    const previous = past.value[past.value.length - 1]!;
    past.value = past.value.slice(0, -1);
    future.value = [...future.value.slice(-(HISTORY_LIMIT - 1)), clonePlacements(placements.value)];
    placements.value = clonePlacements(previous);
  }

  function redo() {
    if (!placements.value || future.value.length === 0) return;
    const next = future.value[future.value.length - 1]!;
    future.value = future.value.slice(0, -1);
    past.value = [...past.value.slice(-(HISTORY_LIMIT - 1)), clonePlacements(placements.value)];
    placements.value = clonePlacements(next);
  }

  async function loadPhotoFile(file: File, invertCouplet: boolean): Promise<void> {
    if (!file.type.startsWith("image/")) {
      throw new Error("请选择图片文件");
    }
    loadingPhoto.value = true;
    const nextUrl = URL.createObjectURL(file);
    try {
      const img = await decodeImage(nextUrl);
      const oldUrl = photoUrl.value;
      const model = analyzeSceneEnvironment(img);

      photoUrl.value = nextUrl;
      photoName.value = file.name || "实景图片";
      photoImg.value = img;
      naturalWidth.value = img.naturalWidth;
      naturalHeight.value = img.naturalHeight;
      envModel.value = model;
      placements.value = createPresetLayout(img.naturalWidth, img.naturalHeight, "door", invertCouplet);
      selectedPiece.value = "upperLine";
      mode.value = "transform";
      past.value = [];
      future.value = [];

      if (oldUrl) URL.revokeObjectURL(oldUrl);
    } catch (err) {
      URL.revokeObjectURL(nextUrl);
      throw err;
    } finally {
      loadingPhoto.value = false;
    }
  }

  function applyPreset(preset: LayoutPreset, invertCouplet: boolean) {
    if (!naturalWidth.value || !naturalHeight.value) return;
    recordSnapshot();
    placements.value = createPresetLayout(naturalWidth.value, naturalHeight.value, preset, invertCouplet);
  }

  function resetSelectedPerspective() {
    const id = selectedPiece.value;
    if (!id || !placements.value) return;
    recordSnapshot();
    placements.value[id].corners = straightenQuad(placements.value[id].corners, id);
  }

  function dispose() {
    if (photoUrl.value) {
      URL.revokeObjectURL(photoUrl.value);
      photoUrl.value = null;
    }
  }

  return {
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
    recordSnapshot,
    undo,
    redo,
    loadPhotoFile,
    applyPreset,
    resetSelectedPerspective,
    dispose,
  };
}
