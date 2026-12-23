<script setup lang="ts">
import { shareUrl, type Work } from "~/utils/couplet";

const props = defineProps<{ work: Work; disabled: boolean }>();
const emit = defineEmits<{
  edit: [];
  scene: [];
  notify: [message: string, failed?: boolean];
}>();
const pending = ref<"link" | "image" | "download">();
const exporting = ref<Work>();
const printArea = useTemplateRef("printArea");
const shareDialog = useTemplateRef("shareDialog");
const shareInput = useTemplateRef("shareInput");
const link = ref("");

async function share() {
  pending.value = "link";
  link.value = shareUrl(location.href, props.work);
  try {
    await navigator.clipboard.writeText(link.value);
    emit("notify", "分享链接已复制");
    useTrackEvent("share", { method: "copy", content_type: "link" });
  } catch {
    await nextTick();
    shareDialog.value?.showModal();
    shareInput.value?.select();
  } finally {
    pending.value = undefined;
  }
}

async function makeImage() {
  const { toBlob } = await import("html-to-image");
  await nextTick();
  if (!printArea.value) throw new Error("Missing artwork");
  const blob = await toBlob(printArea.value, {
    waitForFonts: true,
    preferredFontFormat: "woff2",
    pixelRatio: 2,
  });
  if (!blob) throw new Error("Empty image");
  return blob;
}

async function save(action: "image" | "download") {
  if (action === "image" && (!navigator.clipboard?.write || !window.ClipboardItem)) {
    emit("notify", "浏览器不支持复制图片，请用「保存图片」", true);
    return;
  }
  pending.value = action;
  const { prompt, style, couplet } = props.work;
  exporting.value = { prompt, couplet: { ...couplet }, style: { ...style } };
  try {
    if (action === "image") {
      // Safari requires clipboard.write to run directly inside the click.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": makeImage() })]);
      emit("notify", "春联图片已复制");
    } else {
      const image = await makeImage();
      const anchor = document.createElement("a");
      const url = URL.createObjectURL(image);
      anchor.href = url;
      anchor.download = `${couplet.banner}_春联.png`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      emit("notify", "已开始下载春联");
    }
  } catch {
    emit("notify", action === "image" ? "图片复制失败，请试试保存图片" : "图片保存失败，请稍后重试", true);
  } finally {
    pending.value = undefined;
    exporting.value = undefined;
  }
}
</script>

<template>
  <div role="group" aria-label="春联操作" class="actions">
    <button class="ui-action" :disabled="disabled || !!pending" @click="emit('edit')">
      <Icon name="tabler:pencil" />修改联文
    </button>
    <button type="button" class="ui-action scene-trigger" :disabled="disabled || !!pending" @click="emit('scene')">
      <Icon name="tabler:photo-spark" />实景预览
    </button>
    <button class="ui-action" :disabled="disabled || !!pending" @click="save('image')">
      <Icon v-if="pending === 'image'" class="spinning" name="tabler:loader-2" />
      <Icon v-else name="tabler:copy" />复制图片
    </button>
    <button class="ui-action" :disabled="disabled || !!pending" @click="share">
      <Icon name="tabler:share" />分享链接
    </button>
    <button class="ui-action" :disabled="disabled || !!pending" @click="save('download')">
      <Icon v-if="pending === 'download'" class="spinning" name="tabler:loader-2" />
      <Icon v-else name="tabler:download" />保存图片
    </button>
  </div>

  <dialog ref="shareDialog" aria-labelledby="link-title" @click.self="shareDialog?.close()">
    <form method="dialog">
      <div class="dialog-title">
        <h2 id="link-title">分享链接</h2>
        <button class="icon-action" aria-label="关闭"><Icon name="tabler:x" /></button>
      </div>
      <p>浏览器未能自动复制，请手动复制下方链接。</p>
      <input ref="shareInput" :value="link" readonly aria-label="春联链接" @click="shareInput?.select()" />
    </form>
  </dialog>

  <div v-if="exporting" class="offscreen" aria-hidden="true" inert>
    <div ref="printArea" class="print-area">
      <SpringFestivalCouplets :couplet="exporting.couplet" :settings="exporting.style" print />
    </div>
  </div>
</template>

<style scoped>
.actions {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
  width: 100%;
  padding: 4px;
  background-color: color-mix(in srgb, var(--surface) 96%, transparent);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: 0 3px 10px #4e34100a;
  font-size: 14px;
}
.ui-action {
  position: relative;
  min-height: 42px;
  color: var(--ink);
  gap: 7px;
  border-radius: 8px;
  transition: color 160ms ease, background-color 160ms ease, opacity 160ms ease;
}
.ui-action .iconify { font-size: 18px; }
.ui-action:not(.scene-trigger) + .ui-action:not(.scene-trigger)::before {
  content: "";
  position: absolute;
  left: -3.5px;
  top: 50%;
  translate: 0 -50%;
  height: 17px;
  width: 1px;
  background: var(--border);
  transition: opacity 160ms ease;
}
@media (hover: hover) {
  .actions .ui-action:not(.scene-trigger):hover:enabled {
    color: var(--accent);
    background-color: var(--accent-wash);
  }
  .ui-action:not(.scene-trigger):hover:enabled::before,
  .ui-action:not(.scene-trigger):hover:enabled + .ui-action:not(.scene-trigger)::before { opacity: 0; }
}
.actions .ui-action:not(.scene-trigger):focus-visible {
  color: var(--accent);
  background-color: var(--accent-wash);
  outline-offset: -2px;
}
.actions .ui-action:not(.scene-trigger):active:enabled {
  color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 8%, var(--accent-wash));
}

.actions .ui-action.scene-trigger {
  --scene-angle: 135deg;
  overflow: hidden;
  isolation: isolate;
  color: var(--scene-fg);
  font-weight: 600;
  border: 1px solid transparent;
  background:
    radial-gradient(95% 120% at 0% 0%, var(--scene-bloom-a) 0%, transparent 62%) padding-box padding-box,
    radial-gradient(95% 120% at 100% 100%, var(--scene-bloom-b) 0%, transparent 64%) padding-box padding-box,
    var(--scene-fill) padding-box padding-box,
    conic-gradient(
      from var(--scene-angle),
      var(--scene-rim-1),
      var(--scene-rim-2),
      var(--scene-rim-3),
      var(--scene-rim-4),
      var(--scene-rim-1)
    ) border-box border-box;
  box-shadow: var(--scene-shadow);
  transition: transform 180ms var(--ease), box-shadow 180ms ease, color 160ms ease, opacity 160ms ease;
  animation: scene-border-flow 8s linear infinite;
}
.scene-trigger .iconify {
  color: var(--scene-icon);
  transition: transform 220ms var(--ease), color 180ms ease;
}
.scene-trigger::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--scene-sheen);
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms ease;
}
@media (hover: hover) {
  .actions .ui-action.scene-trigger:hover:enabled {
    color: var(--scene-fg-hover);
    transform: translateY(-1px);
    box-shadow: var(--scene-shadow-hover);
    z-index: 1;
  }
  .actions .ui-action.scene-trigger:hover:enabled::after {
    opacity: 1;
  }
  .actions .ui-action.scene-trigger:hover:enabled .iconify {
    transform: scale(1.08);
    color: var(--scene-icon-hover);
  }
}
.actions .ui-action.scene-trigger:active:enabled {
  color: var(--scene-fg-hover);
  transform: translateY(0) scale(0.985);
  box-shadow: var(--scene-shadow-active);
}
.actions .ui-action.scene-trigger:focus-visible {
  color: var(--scene-fg-hover);
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.actions .ui-action.scene-trigger:disabled {
  box-shadow: none;
  animation: none;
}
@keyframes scene-border-flow {
  to { --scene-angle: 495deg; }
}
.ui-action:disabled { opacity: .55; }
.offscreen { position: fixed; top: 0; left: -9999px; pointer-events: none; }
.print-area { width: 640px; padding: 20px; }
dialog { width: min(420px, 90vw); }
form { padding: 20px 24px 26px; }
.dialog-title { display: flex; justify-content: space-between; align-items: center; }
h2 { font: 26px/1.3 var(--kai); }
p { font-size: 14px; color: var(--muted); margin: 10px 0 14px; }
input { width: 100%; padding: 10px; font-size: 16px; background: var(--field); border: 1px solid var(--border); border-radius: 6px; }

@container display (max-width: 500px) {
  .actions { padding: 3px; gap: 4px; }
  .ui-action { flex-direction: column; gap: 3px; min-height: 50px; font-size: 12px; }
  .ui-action .iconify { font-size: 19px; }
  .ui-action:not(.scene-trigger) + .ui-action:not(.scene-trigger)::before { left: -2.5px; height: 21px; }
}
</style>

<style>
@property --scene-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 135deg;
}

:root {
  --scene-fg: #9e2a20;
  --scene-fg-hover: #8f2219;
  --scene-icon: #c63628;
  --scene-icon-hover: #b82c1f;
  --scene-bloom-a: rgb(255 206 164 / 52%);
  --scene-bloom-b: rgb(242 168 198 / 46%);
  --scene-fill: linear-gradient(135deg, #fff5ee 0%, #fce8e1 52%, #f9e4ec 100%);
  --scene-rim-1: rgb(242 178 134 / 72%);
  --scene-rim-2: rgb(218 88 74 / 86%);
  --scene-rim-3: rgb(214 118 162 / 78%);
  --scene-rim-4: rgb(255 224 194 / 92%);
  --scene-shadow: inset 0 1px 0 rgb(255 255 255 / 72%), 0 2px 10px -3px rgb(204 76 68 / 22%);
  --scene-shadow-hover: inset 0 1px 0 rgb(255 255 255 / 88%), 0 6px 16px -4px rgb(204 76 68 / 30%);
  --scene-shadow-active: inset 0 1px 2px rgb(158 42 32 / 14%), 0 1px 4px -1px rgb(204 76 68 / 22%);
  --scene-sheen: linear-gradient(180deg, rgb(255 255 255 / 34%) 0%, rgb(214 82 68 / 6%) 100%);
}

:root.dark {
  --scene-fg: #fff0e6;
  --scene-fg-hover: #fff7f2;
  --scene-icon: #ffa084;
  --scene-icon-hover: #ffb299;
  --scene-bloom-a: rgb(255 162 114 / 24%);
  --scene-bloom-b: rgb(220 120 166 / 26%);
  --scene-fill: linear-gradient(135deg, #47332d 0%, #50312f 55%, #442f39 100%);
  --scene-rim-1: rgb(255 190 142 / 58%);
  --scene-rim-2: rgb(246 118 102 / 78%);
  --scene-rim-3: rgb(230 138 182 / 64%);
  --scene-rim-4: rgb(255 224 196 / 72%);
  --scene-shadow: inset 0 1px 0 rgb(255 232 216 / 16%), 0 4px 14px -4px rgb(228 96 86 / 34%);
  --scene-shadow-hover: inset 0 1px 0 rgb(255 236 220 / 24%), 0 6px 18px -4px rgb(238 108 96 / 46%);
  --scene-shadow-active: inset 0 1px 2px rgb(0 0 0 / 32%), 0 1px 4px -1px rgb(228 96 86 / 28%);
  --scene-sheen: linear-gradient(180deg, rgb(255 224 204 / 12%) 0%, transparent 100%);
}
</style>
