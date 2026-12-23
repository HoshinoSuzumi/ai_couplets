<script setup lang="ts">
import type { Couplet } from "#shared/types";
import { fieldLabels, fieldLimits, type TextField } from "~/utils/couplet";

const draft = defineModel<Couplet>({ required: true });
const replaceFu = defineModel<boolean>("replaceFu", { required: true });
const emit = defineEmits<{
  save: [];
  cancel: [];
  focus: [field: TextField];
}>();
const form = useTemplateRef("form");
const error = defineModel<string>("error", { required: true });

function update(field: TextField, event: Event) {
  if (event instanceof InputEvent && event.isComposing) return;
  if (field === "summary") replaceFu.value = true;
  draft.value[field] = (event.target as HTMLInputElement).value;
  error.value = "";
}

function focus(field: TextField) {
  const input = form.value?.elements.namedItem(field) as HTMLInputElement | null;
  input?.focus();
  input?.select();
}

function save() {
  for (const key of Object.keys(fieldLabels) as TextField[]) {
    draft.value[key] = draft.value[key].trim();
    if (!draft.value[key]) {
      error.value = "请填好" + fieldLabels[key];
      focus(key);
      return;
    }
  }
  if (Array.from(draft.value.upperLine).length !== Array.from(draft.value.lowerLine).length) {
    error.value = "上下联字数需要相同";
    focus("lowerLine");
    return;
  }
  emit("save");
}

defineExpose({ focus });
</script>

<template>
  <form ref="form" class="editor" @submit.prevent="save" @keydown.esc="!$event.isComposing && emit('cancel')">
    <label v-for="(label, key) in fieldLabels" :key="key" class="field">
      <span>{{ label }}</span>
      <input
        :value="key === 'summary' && !replaceFu ? '福' : draft[key]"
        :name="key"
        :maxlength="fieldLimits[key]"
        :placeholder="`最多${fieldLimits[key]}字`"
        autocomplete="off"
        @focus="emit('focus', key)"
        @input="update(key, $event)"
        @compositionend="update(key, $event)"
      />
    </label>
    <div class="actions">
      <Button soft type="button" @click="emit('cancel')">取消</Button>
      <Button type="submit">
        <template #icon><Icon name="tabler:check" /></template>
        完成修改
      </Button>
    </div>
  </form>
</template>

<style scoped>
.editor {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(90px, 34%);
  grid-template-rows: repeat(3, minmax(40px, 1fr)) auto;
  gap: 14px 20px;
}
.field, .actions { display: flex; align-items: center; gap: 14px; }
.field { font-size: 15px; min-width: 0; }
.field:nth-child(-n + 2), .actions { grid-column: 1 / -1; }
input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  height: 100%;
  padding: 0 12px;
  background: var(--field);
  font-size: 16px;
  transition: border-color var(--fast), box-shadow var(--normal);
}
input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-wash);
}
.actions > :first-child { width: 40%; }
@container panel (max-width: 355px) {
  .editor { gap: 10px 14px; }
  .field, .actions { gap: 8px; font-size: 14px; }
  input { padding-inline: 8px; }
}
@media (max-width: 550px) and (max-height: 710px) {
  .editor { grid-template-rows: repeat(3, minmax(36px, 1fr)) auto; gap: 8px 12px; }
  .actions button { height: 46px; }
}
</style>
