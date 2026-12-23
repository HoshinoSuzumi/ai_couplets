<script setup lang="ts">
import type { SavedWork } from "~/composables/useCoupletHistory";

defineProps<{ entries: SavedWork[]; limit: number }>();
const emit = defineEmits<{ choose: [work: SavedWork]; remove: [work: SavedWork] }>();

const dialog = useTemplateRef("dialog");
const pending = ref<number>();
const format = new Intl.DateTimeFormat("zh-CN", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function show() {
  pending.value = undefined;
  dialog.value?.showModal();
}

function choose(work: SavedWork) {
  emit("choose", work);
  dialog.value?.close();
}

defineExpose({ show });
</script>

<template>
  <dialog ref="dialog" aria-labelledby="history-title" @click.self="dialog?.close()">
    <div class="history">
      <header>
        <div>
          <h2 id="history-title">创作记录</h2>
          <p>仅在本机保留最近 {{ limit }} 副春联</p>
        </div>
        <button class="icon-action" aria-label="关闭创作记录" autofocus @click="dialog?.close()">
          <Icon name="tabler:x" />
        </button>
      </header>
      <ul v-if="entries.length">
        <li v-for="entry in entries" :key="entry.createdAt">
          <button class="work" @click="choose(entry)">
            <span class="title">{{ entry.couplet.banner }}</span>
            <span>{{ entry.couplet.upperLine }}，{{ entry.couplet.lowerLine }}</span>
            <time>{{ format.format(entry.createdAt) }}</time>
          </button>
          <div v-if="pending === entry.createdAt" class="confirm">
            <button class="ui-action" @click="pending = undefined">取消</button>
            <button class="ui-action delete" @click="emit('remove', entry)">确认删除</button>
          </div>
          <button
            v-else
            class="icon-action remove"
            :aria-label="`删除${entry.couplet.banner}`"
            @click="pending = entry.createdAt"
          ><Icon name="tabler:trash" /></button>
        </li>
      </ul>
      <div v-else class="empty">
        <img src="/pattern/spring-seal.webp" width="52" height="52" alt="" />
        <p>还没有作品</p>
        <p>生成或改好的春联会收在这里</p>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.history { display: flex; flex-direction: column; max-height: 80dvh; padding: 26px; }
header, li, .confirm { display: flex; align-items: center; justify-content: space-between; }
header { padding-bottom: 18px; border-bottom: 1px solid var(--border); }
h2 { font: 28px/1.3 var(--kai); margin-bottom: 4px; }
p, time { font-size: 13px; color: var(--muted); }
ul { overflow-y: auto; overscroll-behavior: contain; padding: 4px; margin: 0 -4px; }
li + li { border-top: 1px solid var(--border); }
.work { display: grid; flex: 1; gap: 6px; text-align: left; font-size: 14px; padding: 14px 0; }
.work:hover, .title, .delete { color: var(--accent); }
.title { font: 22px/1.2 var(--kai); }
time { font-size: 12px; }
.remove { color: var(--muted); }
.confirm { flex-wrap: wrap; gap: 4px; font-size: 13px; }
.ui-action { padding-inline: 6px; }
.empty { text-align: center; padding: 48px 0; }
.empty img { margin: 0 auto 16px; rotate: -6deg; }
.empty p:first-of-type { font-size: 17px; margin-bottom: 6px; color: var(--ink); }
</style>
