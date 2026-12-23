<script setup lang="ts">
defineProps<{ busy: boolean }>();
defineEmits<{ history: [] }>();
const dark = useDark({ storageKey: "chunlian-theme" });
const mounted = useMounted();
const isDark = computed(() => mounted.value && dark.value);
</script>

<template>
  <header class="masthead">
    <div class="wordmark">
      <img src="/pattern/spring-seal.webp" alt="" width="44" height="44" />
      春联小铺
    </div>
    <nav aria-label="工具">
      <button class="ui-action" :disabled="busy" aria-haspopup="dialog" @click="$emit('history')">
        <Icon name="tabler:history" />
        创作记录
      </button>
      <span class="divider" aria-hidden="true" />
      <button
        class="icon-action"
        :aria-label="isDark ? '切换至浅色' : '切换至深色'"
        :title="isDark ? '切换至浅色' : '切换至深色'"
        @click="dark = !dark"
      >
        <Transition name="turn" mode="out-in">
          <Icon v-if="isDark" key="light" name="tabler:sun" />
          <Icon v-else key="dark" name="tabler:moon" />
        </Transition>
      </button>
      <a
        class="icon-action"
        href="https://github.com/HoshinoSuzumi/ai_couplets"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="在 GitHub 查看源码"
        title="在 GitHub 查看源码"
      >
        <Icon name="tabler:brand-github" />
      </a>
    </nav>
  </header>
</template>

<style scoped>
.masthead, nav, .wordmark { display: flex; align-items: center; }
.masthead {
  justify-content: space-between;
  padding: 26px 0;
  width: min(90%, 1392px);
  margin-inline: auto;
}

.wordmark {
  gap: 8px;
  font: 34px/1 var(--kai);
  letter-spacing: .035em;
}

.wordmark img { transform: rotate(-5deg); filter: var(--seal-filter, none); }
nav { gap: 4px; font-size: 16px; }
.ui-action { padding: 0 12px; font-size: 15px; }
.divider { width: 1px; height: 18px; background: currentColor; opacity: .2; margin: 0 8px; }
.turn-enter-active, .turn-leave-active { transition: transform 160ms var(--ease), opacity 120ms; }
.turn-enter-from { opacity: 0; transform: rotate(-12deg); }
.turn-leave-to { opacity: 0; transform: rotate(12deg); }

@media (max-width: 640px) {
  .masthead { width: calc(100% - 32px); padding: 14px 0; }
  .wordmark { font-size: 26px; gap: 4px; }
  .wordmark img { width: 34px; height: 34px; }
  nav { gap: 0; margin-right: -6px; }
  .ui-action { font-size: 13px; padding: 0 6px; gap: 4px; }
  .divider { margin: 0 3px; }
  .icon-action { width: 36px; }
}

@media (max-width: 370px) {
  .wordmark { font-size: 22px; }
  .wordmark img { width: 28px; height: 28px; }
  .divider, .ui-action .iconify { display: none; }
}
</style>
