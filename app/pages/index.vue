<script setup lang="ts">
import type { Couplet } from "#shared/types";
import {
  defaultStyle,
  exampleCouplet,
  readCouplet,
  readStyle,
  type TextField,
  type Work,
} from "~/utils/couplet";

const { generateCouplet, generating, cancel } = useCoupletGenerator();
const history = useCoupletHistory();
const { entries } = history;
const historyDialog = useTemplateRef("historyDialog");
const sceneStudio = useTemplateRef("sceneStudio");
const preview = useTemplateRef("preview");
const editor = useTemplateRef("editor");

const params = useRequestURL().searchParams;
const shared = params.get("couplets");
let initialCouplet: Couplet | undefined;
if (shared) {
  try {
    initialCouplet = readCouplet(JSON.parse(shared));
  } catch {
    // A truncated share link can still open the editor with the example.
  }
  if (!initialCouplet) {
    onMounted(() => notify("分享链接不完整，已显示示例春联", true));
  }
}
const prompt = ref((params.get("prompt") || "").slice(0, 100));
const writtenFor = ref(initialCouplet ? prompt.value : undefined);
const couplet = ref(initialCouplet ?? { ...exampleCouplet });
const settings = ref(readStyle(params));
const draft = ref<Couplet>({ ...couplet.value });
const active = ref<TextField>();
const editing = computed(() => active.value !== undefined);
const revision = ref(0);
const styling = ref(false);
const error = ref("");
const notice = ref<{ message: string; failed: boolean }>();
const { start: hideNotice } = useTimeoutFn(() => (notice.value = undefined), 2800, { immediate: false });

const work = computed<Work>(() => ({
  couplet: couplet.value,
  style: settings.value,
  prompt: writtenFor.value ?? "",
}));

function notify(message: string, failed = false) {
  notice.value = { message, failed };
  hideNotice();
}

function showResult(replay = true) {
  styling.value = false;
  if (replay) revision.value++;
  nextTick(() => {
    const node = preview.value;
    if (node && node.getBoundingClientRect().top < 0) {
      node.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  });
}

async function generate() {
  if (generating.value || editing.value) return;
  error.value = "";
  const theme = prompt.value.trim();
  useTrackEvent("search", { search_term: theme || "No prompt" });
  try {
    const result = await generateCouplet(theme);
    if (!result) return;
    couplet.value = result;
    writtenFor.value = theme;
    history.save(work.value);
    showResult();
    useTrackEvent("generate_couplet", { prompt: theme || "No prompt" });
  } catch {
    error.value = "未能生成，请稍后重试";
  }
}

function restore(entry: Work) {
  couplet.value = { ...entry.couplet };
  prompt.value = entry.prompt;
  writtenFor.value = entry.prompt;
  settings.value = { ...entry.style };
  error.value = "";
  showResult();
}

let initialStyle = { ...defaultStyle };
let returnFocus: HTMLElement | null;

async function edit(field: TextField) {
  styling.value = false;
  if (!editing.value) {
    returnFocus = document.activeElement as HTMLElement | null;
    initialStyle = { ...settings.value };
    draft.value = { ...couplet.value };
    error.value = "";
  }
  active.value = field;
  await nextTick();
  editor.value?.focus(field);
}

function finishEdit(save: boolean) {
  if (!editing.value) return;
  if (save) {
    couplet.value = { ...draft.value };
    history.save(work.value);
    notify("联文已修改");
    showResult(false);
  } else {
    settings.value = initialStyle;
  }
  active.value = undefined;
  error.value = "";
  nextTick(() => returnFocus?.focus({ preventScroll: true }));
}

function toggleSettings() {
  styling.value = !styling.value;
  // Place the controls and the preview together when a small screen is scrolled.
  if (styling.value && preview.value && preview.value.getBoundingClientRect().top < 0) {
    preview.value.scrollIntoView({ block: "start" });
  }
}

watch(prompt, () => { error.value = ""; });
watch(settings, () => {
  if (!editing.value) history.updateStyle(work.value);
}, { deep: true });

</script>

<template>
  <div class="studio">
    <Topbar :busy="generating || editing" @history="historyDialog?.show()" />

    <main>
      <section ref="preview" class="display" aria-label="春联作品">
        <div class="mount">
          <SpringFestivalCouplets
            :couplet="editing ? draft : couplet"
            :settings="settings"
            :revision="revision"
            :writing="generating"
            :active-field="active"
            @edit="edit"
          />
        </div>
        <CoupletActions
          :work="work"
          :disabled="generating || editing"
          @edit="edit('upperLine')"
          @scene="sceneStudio?.show()"
          @notify="notify"
        />
        <span class="sr-only" aria-live="polite">{{ couplet.banner }}，{{ couplet.upperLine }}，{{ couplet.lowerLine }}</span>
      </section>

      <div class="panel" :class="{ styling }">
        <div class="panel-header">
          <h1 class="panel-title">
            <span class="title-text">{{ editing ? "修改联文" : "写副春联" }}</span>
            <span class="title-style">春联样式</span>
            <span class="imprint" aria-hidden="true">迎春</span>
          </h1>
          <p v-if="editing && error" class="form-error" role="alert">{{ error }}</p>
          <button
            v-if="!editing"
            type="button"
            class="ui-action style-toggle"
            :aria-expanded="styling"
            aria-controls="style-options"
            :disabled="generating"
            @click="toggleSettings"
          >
            <Icon :name="styling ? 'tabler:arrow-left' : 'tabler:adjustments-horizontal'" />
            {{ styling ? "返回创作" : "调样式" }}
          </button>
        </div>
        <CoupletComposer
          v-model="prompt"
          :inert="editing"
          :generating="generating"
          :error="editing ? '' : error"
          :repeat="writtenFor === prompt.trim()"
          @generate="generate"
          @cancel="cancel"
        />
        <CoupletEditor
          ref="editor"
          v-model="draft"
          v-model:replace-fu="settings.replaceFu"
          v-model:error="error"
          :inert="!editing"
          @focus="active = $event"
          @save="finishEdit(true)"
          @cancel="finishEdit(false)"
        />
        <CoupletSettings id="style-options" v-model="settings" :subject="(editing ? draft : couplet).summary" />
      </div>
    </main>

    <Footer />
    <HistoryDialog
      ref="historyDialog"
      :entries="entries"
      :limit="history.limit"
      @choose="restore"
      @remove="history.remove"
    />
    <SceneStudio ref="sceneStudio" :work="work" @notify="notify" />

    <Transition name="notice">
      <div v-if="notice" role="status" class="notice">
        <Icon :name="notice.failed ? 'tabler:alert-circle' : 'tabler:check'" />
        {{ notice.message }}
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.studio {
  isolation: isolate;
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100svh;
  overflow: clip;
}

.studio::before, .studio::after {
  content: "";
  position: absolute;
  left: 0;
  z-index: -1;
  pointer-events: none;
  background: url("/pattern/landscape.webp") no-repeat;
  background-size: 100% 100%;
  opacity: var(--painting-opacity, .86);
  filter: var(--painting-filter, none);
}

.studio::before {
  top: 61px;
  width: clamp(550px, 100vw - 596px, 1160px);
  aspect-ratio: 1.5;
  mask-image: linear-gradient(to bottom, transparent, black 9% 50%, transparent 61%), linear-gradient(to right, black 34%, transparent 75%);
  mask-composite: intersect;
}

.studio::after {
  bottom: 0;
  width: 100%;
  height: min(100%, 62vw, 1080px);
  background-position: center bottom;
  mask-image: linear-gradient(to top, black 20%, transparent 47%);
}

main {
  margin: auto;
  width: min(calc(100% - 100px), 1072px);
  display: grid;
  grid-template-columns: 1.07fr 1fr;
  align-items: center;
  gap: clamp(56px, 9vw, 140px);
  padding-block: 24px 38px;
}

.display {
  container-name: display;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(24px, 4.4vh, 48px);
  min-width: 0;
}

.mount { width: min(92%, clamp(385px, 60svh, 466px)); }
.panel {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  container: panel / inline-size;
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
  border-radius: 18px;
  padding: 30px clamp(25px, 2.5vw, 36px) 24px;
  box-shadow: var(--shadow);
}

/* Both forms size the same grid track, including when one is inert. */
.panel .editor, .panel .composer {
  grid-area: 2 / 1;
  min-width: 0;
  transition: opacity 180ms, transform 260ms var(--ease);
}
.panel [inert] {
  visibility: hidden;
  opacity: 0;
  transform: translateY(2px);
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 40px;
  margin-bottom: 21px;
}

.style-toggle, .title-style { display: none; }

.panel-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font: 38px/1.2 var(--kai);
}

.imprint {
  writing-mode: vertical-rl;
  color: var(--accent);
  border: 1px solid;
  border-radius: 3px;
  letter-spacing: .02em;
  font-size: 14px;
  line-height: 1.13;
  padding: 2px 0;
  rotate: 4deg;
}

.form-error {
  font-size: 13px;
  color: var(--accent);
}

.notice {
  position: fixed;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  bottom: calc(36px + env(safe-area-inset-bottom));
  left: 50%;
  translate: -50% 0;
  background: var(--ink);
  color: var(--surface);
  max-width: 90vw;
  width: max-content;
  padding: 12px 20px;
  border-radius: 10px;
  font-size: 14px;
  z-index: 2;
  box-shadow: var(--shadow);
  pointer-events: none;
}

.notice-enter-active { transition: opacity 200ms, transform 310ms var(--ease); }
.notice-leave-active { transition: opacity 160ms, transform 160ms ease-in; }
.notice-enter-from, .notice-leave-to { opacity: 0; transform: translateY(4px); }

@media (min-width: 881px) and (max-height: 840px) {
  .studio :deep(.masthead) { padding-block: 17px; }
  main { padding-block: 9px 18px; }
  .panel { padding-block: 24px 18px; }
  .display { gap: 26px; }
  .studio :deep(footer) { padding-block: 18px; }
}

@media (min-width: 881px) and (max-height: 745px) {
  .studio :deep(.masthead) { padding-block: 13px; }
  main { padding-block: 8px 12px; }
  .panel { padding-block: 22px 16px; }
  .display { gap: 22px; }
  .studio :deep(footer) { padding-block: 14px; }
}

@media (min-width: 881px) and (max-width: 1100px) {
  main { width: 89%; gap: 5vw; grid-template-columns: 1fr minmax(370px, 1fr); }
  .studio::before { width: 46vw; }
  .panel { padding-inline: 23px; }
}

@media (max-width: 880px) {
  main {
    grid-template-columns: minmax(0, 1fr);
    width: min(92%, 490px);
    gap: 22px;
    padding-block: 26px 8px;
  }
  .studio::before { width: min(90%, 467px); top: 62px; }
  .studio::after { bottom: 48px; height: 47%; background-size: cover; background-position: 10% bottom; mask-image: linear-gradient(to top, transparent, black 8% 22%, transparent 44%); }
  .display { gap: 20px; scroll-margin-block: 12px; }
  .mount { width: min(78%, 360px, 39svh); }
  .style-toggle {
    display: inline-flex;
    font-size: 14px;
    padding-inline: 8px;
    margin-right: -8px;
    color: var(--muted);
  }
  .panel .settings {
    grid-area: 2 / 1;
    transition: opacity 200ms, transform 280ms var(--ease), visibility 200ms;
  }
  .panel:not(.styling) .settings, .styling .composer {
    visibility: hidden;
    pointer-events: none;
    transform: translateY(2px);
    opacity: 0;
  }
  .styling .title-text { display: none; }
  .styling .title-style { display: inline; }
  .panel .settings { display: flex; flex-direction: column; justify-content: space-evenly; margin-top: 0; padding: 0; border: none; }
}

@media (max-width: 550px) {
  main { padding-top: 12px; gap: 15px; }
  .display { gap: 12px; }
  .mount { width: min(78%, clamp(200px, 82svh - 375px, 39svh)); }
  .panel { padding: 14px 19px 19px; border-radius: 15px; }
  .panel-header { margin-bottom: 10px; }
  .panel-title { font-size: 29px; gap: 7px; }
  .imprint { font-size: 11px; }
  .studio::after { background-position: 3% bottom; height: 50%; }
}
@media (max-width: 550px) and (max-height: 710px) {
  .mount { width: min(77%, clamp(150px, 83svh - 332px, 245px)); }
  .studio::before { width: 79vw; }
  main { gap: 10px; padding-top: 3px; }
  .display { gap: 7px; }
  .panel { padding-block: 10px 14px; }
  .panel-header { margin-bottom: 6px; }
  .panel-title { font-size: 26px; }
}

@media (max-width: 550px) and (max-height: 600px) {
  .studio :deep(.masthead) { padding-block: 9px; }
  .studio::before { top: 52px; }
}
</style>
