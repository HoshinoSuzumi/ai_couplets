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
    <button class="ui-action" :disabled="disabled || !!pending" @click="emit('scene')">
      <Icon name="tabler:photo-plus" />实景试贴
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
.ui-action + .ui-action::before {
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
  .actions .ui-action:hover:enabled {
    color: var(--accent);
    background-color: var(--accent-wash);
  }
  .ui-action:hover:enabled::before,
  .ui-action:hover:enabled + .ui-action::before { opacity: 0; }
}
.actions .ui-action:focus-visible {
  color: var(--accent);
  background-color: var(--accent-wash);
  outline-offset: -2px;
}
.actions .ui-action:active:enabled {
  color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 8%, var(--accent-wash));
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
  .ui-action + .ui-action::before { left: -2.5px; height: 21px; }
}
</style>
