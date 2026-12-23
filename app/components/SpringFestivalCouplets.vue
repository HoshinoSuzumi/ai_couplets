<script setup lang="ts">
import type { Couplet } from "#shared/types";
import { fieldLabels, type CoupletStyle, type TextField } from "~/utils/couplet";

const props = defineProps<{
  couplet: Couplet;
  settings: CoupletStyle;
  writing?: boolean;
  revision?: number;
  activeField?: TextField;
  print?: boolean;
}>();

defineEmits<{ edit: [field: TextField] }>();

const pieces = computed(() => {
  const { couplet, settings } = props;
  const upper = Array.from(couplet.upperLine);
  const lower = Array.from(couplet.lowerLine);
  const banner = Array.from(couplet.banner);
  const lineSize = Math.min(12.3, 85 / Math.max(upper.length, lower.length));
  return [
    {
      key: "banner",
      place: "banner",
      letters: settings.invertCouplet ? banner.reverse() : banner,
      size: Math.min(12.6, 54 / banner.length),
    },
    {
      key: "upperLine",
      place: settings.invertCouplet ? "right" : "left",
      letters: upper,
      size: lineSize,
    },
    {
      key: "lowerLine",
      place: settings.invertCouplet ? "left" : "right",
      letters: lower,
      size: lineSize,
    },
    {
      key: "summary",
      place: "diamond",
      letters: [settings.replaceFu ? couplet.summary : "福"],
      size: 24.5,
    },
  ] as const;
});
</script>

<template>
  <div
    class="couplet"
    :class="{ gold: !settings.blackText, cursive: settings.cursive, writing, print }"
    role="group"
    aria-label="春联预览"
    :aria-busy="writing"
  >
    <button
      v-for="piece in pieces"
      :key="piece.key"
      type="button"
      class="sheet"
      :class="[piece.place, { inverted: piece.place === 'diamond' && settings.invertFu, editing: activeField === piece.key }]"
      :aria-label="`编辑${fieldLabels[piece.key]}，${piece.key === 'summary' ? piece.letters[0] : couplet[piece.key]}`"
      :disabled="writing || print"
      @click="$emit('edit', piece.key)"
    >
      <span class="frame" aria-hidden="true" />
      <span
        :key="revision"
        class="letters"
        :style="{ fontSize: piece.size + 'cqw' }"
        aria-hidden="true"
      >
        <span
          v-for="(letter, i) in piece.letters"
          :key="i"
          class="glyph"
          :class="{ 'custom-center': piece.key === 'summary' && letter !== '福' }"
          :style="{ '--ink-delay': Math.min(i * 33, 290) + 'ms' }"
        >{{ letter }}</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.couplet {
  container-type: inline-size;
  position: relative;
  width: 100%;
  aspect-ratio: 100 / 119;
  color: #1c100c;
  font-family: var(--kai);
  font-weight: 400;
  line-height: 1;
  isolation: isolate;
  transition: color var(--normal);
}

.cursive { font-family: var(--cao); }
.gold { color: #ffe294; text-shadow: 0 .2cqw .4cqw #74200b73; }

.sheet {
  position: absolute;
  display: grid;
  place-items: center;
  background: #d3291f url("/pattern/vermilion.webp") center / 70cqw auto;
  border-radius: .4cqw;
  box-shadow: 0 .35cqw .55cqw #59200617, 0 1.4cqw 2.6cqw -.8cqw #6c29092b, inset 0 0 .3cqw #9922104a;
  cursor: text;
  transition: rotate 520ms cubic-bezier(.4, 0, .2, 1);
}

.banner { width: 61%; height: 18cqw; top: 0; left: 19.5%; background-position: 60% 80%; }
.left, .right { top: 23cqw; height: 96cqw; width: 19%; }
.left { left: 0; background-position: 46% 0; }
.right { right: 0; background-position: 6% 37%; }
.diamond { width: 31%; height: 31cqw; top: 55.5cqw; left: 34.5%; rotate: 45deg; background-size: 61cqw; }
.inverted { rotate: 225deg; }

.frame {
  position: absolute;
  inset: 1.18cqw;
  border: max(1px, .18cqw) solid #f4c775a6;
  pointer-events: none;
  transition: border-color 200ms;
}

.frame::before {
  content: "";
  position: absolute;
  inset: -.6cqw;
  border: max(1px, .18cqw) solid #ffdc909e;
  --ends: black 3.2cqw, transparent 3.2cqw calc(100% - 3.2cqw), black 0;
  mask-image: linear-gradient(to bottom, var(--ends)), linear-gradient(to right, var(--ends));
  mask-composite: intersect;
}

.letters {
  display: flex;
  justify-content: space-evenly;
  align-items: center;
  width: 100%;
  height: 100%;
  white-space: nowrap;
  pointer-events: none;
}

.left .letters, .right .letters { flex-direction: column; padding-block: 3.3cqw; }
.banner .letters { padding-inline: 3.6cqw; }
.diamond .letters { rotate: -45deg; }
/* Longer diagonal strokes need room above the two lower edges of the diamond. */
.custom-center { font-size: .8em; translate: 0 -.04em; }
.cursive .glyph { scale: 1.06; }
.glyph {
  display: block;
  line-height: 1;
  text-align: center;
  animation: ink 350ms var(--ease) calc(var(--ink-delay) + var(--start, 0ms)) backwards;
}

.banner { animation: hang 390ms var(--ease) backwards; }
.left, .right { animation: unfurl 500ms var(--ease) 70ms backwards; --start: 110ms; }
.right { animation-delay: 115ms; --start: 155ms; }
.diamond { animation: press 320ms var(--ease) 310ms backwards; --start: 260ms; }

.sheet.editing {
  outline: 1.5px dashed var(--accent);
  outline-offset: 6px;
}
.sheet.editing .glyph { animation-delay: 0ms; animation-duration: 100ms; }

@media (hover: hover) {
  .sheet:not(:disabled):hover .frame { border-color: #ffdc90; }
}

.writing .letters { opacity: .8; }
.letters { transition: opacity var(--normal); }
.print .sheet { box-shadow: none; }
.print .sheet, .print .glyph, .print .letters { animation: none; transition: none; }

@keyframes ink {
  from { opacity: 0; transform: translateY(-.025em); filter: blur(.035em); }
  to { opacity: 1; transform: none; filter: blur(0); }
}
@keyframes hang {
  from { opacity: 0; transform: translateY(-.8cqw); }
}
@keyframes unfurl {
  from { clip-path: inset(-4% -40% 100%); opacity: .5; }
  to { clip-path: inset(-4% -40% -4%); opacity: 1; }
}
@keyframes press {
  from { opacity: 0; transform: scale(1.035); }
}
</style>
