<script setup lang="ts">
import pkg from "../../package.json";

const commit = (import.meta.env.VITE_COMMIT_REF || "").slice(0, 7);
const builtAt = Number(import.meta.env.VITE_APP_BUILD_TIME);
</script>

<template>
  <footer>
    <a href="https://bh8.ga" rel="noopener noreferrer" target="_blank">© Timothy Yin</a>
    <a href="https://deepseek.com" rel="noopener noreferrer" target="_blank">由 DeepSeek 强力驱动</a>
    <a
      v-if="commit"
      :href="`https://github.com/HoshinoSuzumi/ai_couplets/commit/${commit}`"
      :title="builtAt ? new Date(builtAt).toISOString().slice(0, 10) : commit"
      rel="noopener noreferrer"
      target="_blank"
    >v{{ pkg.version }} ({{ commit }})</a>
    <span v-else>v{{ pkg.version }}</span>
  </footer>
</template>

<style scoped>
footer {
  padding: 28px 12px calc(25px + env(safe-area-inset-bottom));
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  row-gap: 8px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1;
}
footer > * { padding-inline: 14px; }
footer > * + * { border-left: 1px solid color-mix(in srgb, currentColor 32%, transparent); }
@media (max-width: 480px) {
  footer { padding-top: 24px; font-size: 11px; }
  footer > * { padding-inline: 9px; }
}
</style>
