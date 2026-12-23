<script setup lang="ts">
const prompt = defineModel<string>({ required: true });
defineProps<{ generating: boolean; error: string; repeat: boolean }>();
const emit = defineEmits<{ generate: []; cancel: [] }>();

const ideas = [
  ["阖家安康", "财源广进", "金榜题名"],
  ["乔迁新居", "开业大吉", "喜结良缘"],
  ["远游归家", "岁岁平安", "新春团圆"],
  ["猫狗双全", "准点下班", "逢考必过"],
];
const batch = ref(0);

function shortcut(event: KeyboardEvent) {
  if (event.isComposing || (!event.metaKey && !event.ctrlKey)) return;
  event.preventDefault();
  emit("generate");
}
</script>

<template>
  <form class="composer" @submit.prevent="emit('generate')">
    <div class="prompt-box">
      <textarea
        v-model="prompt"
        aria-label="春联主题"
        aria-keyshortcuts="Control+Enter Meta+Enter"
        placeholder="写下新年心愿，或是想送给谁的祝福"
        maxlength="100"
        rows="3"
        :disabled="generating"
        @keydown.enter="shortcut"
      />
      <div class="field-foot">
        <p v-if="error" role="alert">{{ error }}</p>
        <span class="count">{{ prompt.length }} / 100</span>
      </div>
    </div>

    <div class="ideas">
      <div :key="batch" class="options">
        <button
          v-for="(idea, i) in ideas[batch]"
          :key="idea"
          type="button"
          class="idea"
          :style="{ animationDelay: i * 32 + 'ms' }"
          :disabled="generating"
          :aria-pressed="prompt === idea"
          @click="prompt = prompt === idea ? '' : idea"
        >{{ idea }}</button>
      </div>
      <button
        type="button"
        class="shuffle"
        :disabled="generating"
        @click="batch = (batch + 1) % ideas.length"
      >
        <Icon name="tabler:refresh" />
        换一批
      </button>
    </div>
    <div class="submit-row">
      <Button type="submit" class="generate" :loading="generating">
        <template #icon><Icon name="tabler:brush" /></template>
        <span aria-live="polite">{{ generating ? "正在落笔" : repeat ? "再写一副" : "生成春联" }}</span>
      </Button>
      <button v-if="generating" class="cancel" type="button" @click="emit('cancel')">取消</button>
    </div>
  </form>
</template>

<style scoped>
.prompt-box {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--field);
  transition: border-color var(--fast), box-shadow var(--normal);
}

.prompt-box:hover { border-color: var(--light-ink); }

.prompt-box:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-wash);
}

textarea {
  padding: 14px 16px 0;
  font-size: 15px;
  line-height: 1.8;
  width: 100%;
  outline: none;
  resize: none;
  background: transparent;
}

textarea::placeholder { color: var(--light-ink); }
.field-foot { display: flex; align-items: center; padding: 4px 14px 10px; font-size: 12px; color: var(--accent); }
.count { margin-left: auto; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.ideas, .options, .shuffle { display: flex; align-items: center; }
.ideas { justify-content: space-between; gap: 4px; margin: 10px 0 19px; font-size: 13px; }
.options { gap: 8px; }
.idea {
  padding: 6px 12px;
  color: var(--muted);
  background: var(--wash);
  border-radius: 6px;
  animation: offer var(--normal) var(--ease) backwards;
}

.idea[aria-pressed="true"] { color: var(--accent); background: var(--accent-wash); box-shadow: inset 0 0 0 1px currentColor; }
.shuffle { padding: 8px 0 8px 6px; gap: 5px; color: var(--muted); }
.generate.loading { opacity: 1; }
.submit-row { position: relative; }
.cancel {
  position: absolute;
  inset-block: 5px;
  right: 6px;
  padding-inline: 12px;
  font-size: 14px;
  color: white;
  border-radius: 6px;
}
.cancel:focus-visible { outline-color: white; outline-offset: 0; }
.cancel:hover { background: #ffffff20; }

@media (hover: hover) {
  .idea:hover:not(:disabled), .shuffle:hover:not(:disabled) { color: var(--accent); }
  .idea:hover:not(:disabled) { background: var(--accent-wash); }
}

@keyframes offer {
  from { opacity: 0; transform: translateY(2px); }
}
@container panel (max-width: 355px) {
  textarea { font-size: 16px; line-height: 1.55; padding: 12px 12px 0; }
  .ideas { margin: 8px 0 14px; }
  .options { gap: 6px; }
  .idea { padding: 7px 8px; }
}
@container panel (max-width: 300px) {
  .ideas { font-size: 12px; }
  .options { gap: 4px; }
  .idea { padding-inline: 6px; }
  .shuffle { gap: 3px; }
}
@media (max-width: 880px) {
  textarea { height: 72px; font-size: 16px; line-height: 1.65; }
}
@media (max-width: 550px) and (max-height: 710px) {
  .ideas { margin-block: 6px 10px; }
  textarea { height: 62px; font-size: 16px; line-height: 1.55; padding-top: 9px; }
  .field-foot { padding: 4px 10px 7px; }
  .generate { height: 46px; }
}
</style>
