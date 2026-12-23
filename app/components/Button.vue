<script lang="ts" setup>
defineProps<{ soft?: boolean; disabled?: boolean; loading?: boolean }>();
</script>

<template>
  <button
    class="action-button"
    :class="{ soft, loading }"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
  >
    <Icon v-if="loading" name="tabler:loader-2" class="spinning" aria-hidden="true" />
    <slot v-else name="icon" />
    <slot />
  </button>
</template>

<style scoped>
.action-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  width: 100%;
  height: 52px;
  border: 1px solid #a82b20;
  border-radius: 9px;
  color: #fffbf0;
  font-size: 17px;
  font-weight: 600;
  letter-spacing: .1em;
  background: var(--button);
  box-shadow: inset 0 1px 1px #fff2, 0 2px 4px #971f1012;
  transition: background-color 180ms ease;
}

.soft {
  font-weight: 500;
  border-color: var(--border);
  background: var(--field);
  color: var(--ink);
  box-shadow: none;
}

@media (hover: hover) {
  .action-button:not(.soft):hover:not(:disabled) {
    background-color: color-mix(in srgb, var(--button) 94%, black);
  }
  .soft:hover:not(:disabled) {
    background-color: var(--wash);
  }
}

.action-button:not(.soft):active:not(:disabled) {
  background-color: color-mix(in srgb, var(--button) 89%, black);
}
.soft:active:not(:disabled) { background-color: var(--border); }
.action-button:disabled:not(.loading) { opacity: .57; }
.loading { cursor: wait; }
</style>
