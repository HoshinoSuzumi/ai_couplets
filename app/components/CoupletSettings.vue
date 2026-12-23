<script setup lang="ts">
import type { CoupletStyle } from "~/utils/couplet";
const props = defineProps<{ subject: string }>();
const settings = defineModel<CoupletStyle>({ required: true });

const switches = computed(() => [
  { key: "invertCouplet", label: "上联在右" },
  { key: "invertFu", label: (settings.value.replaceFu && props.subject ? props.subject : "福") + "字倒贴" },
  { key: "replaceFu", label: "随主题换福字" },
] as const);
</script>

<template>
  <section class="settings" aria-label="春联样式">
    <div class="appearance">
      <div class="group">
        <span>书体</span>
        <div class="types" role="group" aria-label="书体" :class="{ cursive: settings.cursive }">
          <button :aria-pressed="!settings.cursive" @click="settings.cursive = false">楷书</button>
          <button :aria-pressed="settings.cursive" @click="settings.cursive = true">行草</button>
        </div>
      </div>

      <div class="group">
        <span>墨色</span>
        <div class="swatches" role="group" aria-label="墨色">
          <button
            class="black"
            title="墨黑"
            aria-label="墨黑"
            :aria-pressed="settings.blackText"
            @click="settings.blackText = true"
          ><Icon name="tabler:check" /></button>
          <button
            class="gold"
            title="鎏金"
            aria-label="鎏金"
            :aria-pressed="!settings.blackText"
            @click="settings.blackText = false"
          ><Icon name="tabler:check" /></button>
        </div>
      </div>
    </div>
    <div class="switches">
      <label v-for="item in switches" :key="item.key" class="switch-row">
        {{ item.label }}
        <input v-model="settings[item.key]" role="switch" type="checkbox" />
      </label>
    </div>
  </section>
</template>

<style scoped>
.settings { font-size: 15px; border-top: 1px solid var(--border); margin-top: 26px; padding-top: 23px; }
.appearance, .group, .swatches, .switch-row, .types { display: flex; align-items: center; }
.appearance, .switch-row { justify-content: space-between; }
.group { gap: 15px; }

.types {
  position: relative;
  padding: 3px;
  border-radius: 8px;
  background: var(--wash);
  isolation: isolate;
}
.types::before {
  content: "";
  position: absolute;
  inset: 3px 50% 3px 3px;
  border-radius: 6px;
  background: var(--field);
  box-shadow: 0 1px 4px #321e0b1a;
  transition: transform var(--normal) var(--ease);
}
.types.cursive::before { transform: translateX(100%); }
.types button {
  position: relative;
  width: 64px;
  height: 32px;
  font-size: 14px;
  color: var(--muted);
  border-radius: 6px;
}
.types button[aria-pressed="true"] { color: var(--accent); font-weight: 600; }
.swatches { gap: 5px; }
.swatches button {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  position: relative;
  border-radius: 50%;
}
.swatches button::before {
  content: "";
  position: absolute;
  inset: 6px;
  border-radius: 50%;
  background: var(--swatch);
  outline: 1px solid transparent;
  outline-offset: 2px;
  transition: outline-color var(--fast);
}
.swatches button[aria-pressed="true"]::before { outline-color: var(--swatch); }
.swatches .iconify { opacity: 0; color: white; font-size: 16px; scale: .88; transition: opacity var(--fast), scale var(--normal) var(--ease); }
.swatches button[aria-pressed="true"] .iconify { scale: 1; opacity: 1; }
.black { --swatch: #28231f; }
.gold { --swatch: #cc9a43; }
.black::before { box-shadow: var(--swatch-shadow, none); }
.swatches .black[aria-pressed="true"]::before { outline-color: var(--swatch-ring, var(--swatch)); }

.switches { display: grid; gap: 1px; margin-top: 14px; }
.switch-row { min-height: 43px; user-select: none; cursor: pointer; }
input {
  appearance: none;
  width: 39px;
  height: 23px;
  padding: 3px;
  border-radius: 99px;
  background: color-mix(in srgb, var(--muted) 28%, var(--field));
  cursor: pointer;
  transition: background-color 180ms;
}
input:checked { background: var(--button); }
input::before {
  content: "";
  display: block;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: white;
  box-shadow: 0 1px 3px #30140833;
  transition: transform 250ms var(--ease);
}
input:checked::before { transform: translateX(16px); }
@media (hover: hover) {
  .types button:hover, .switch-row:hover { color: var(--accent); }
  .swatches button[aria-pressed="false"]:hover::before { outline-color: var(--border); }
}
@container panel (max-width: 355px) {
  .settings { margin-top: 20px; padding-top: 18px; font-size: 14px; }
  .group { gap: 9px; }
  .types button { width: 51px; }
  .swatches { gap: 0; }
  .switches { margin-top: 9px; }
}
@container panel (max-width: 275px) {
  .group { gap: 5px; }
  .types button { width: 44px; }
}
</style>
