import type { Couplet } from "#shared/types";
import type { Work } from "~/utils/couplet";

export interface SavedWork extends Work {
  createdAt: number;
}

function sameText(a: Couplet, b: Couplet) {
  return a.banner === b.banner && a.upperLine === b.upperLine &&
    a.lowerLine === b.lowerLine && a.summary === b.summary;
}

export function useCoupletHistory() {
  const limit = 20;
  const entries = useLocalStorage<SavedWork[]>("chunlian-history", [], {
    initOnMounted: true,
    writeDefaults: false,
  });

  function save(work: Work) {
    const { couplet, style, prompt } = work;
    const entry = { couplet: { ...couplet }, style: { ...style }, prompt, createdAt: Date.now() };
    const others = entries.value.filter(item => !sameText(item.couplet, couplet));
    entries.value = [entry, ...others].slice(0, limit);
  }

  function updateStyle(work: Work) {
    const entry = entries.value.find(item => sameText(item.couplet, work.couplet));
    if (entry) entry.style = { ...work.style };
  }

  function remove(entry: SavedWork) {
    entries.value = entries.value.filter(item => item.createdAt !== entry.createdAt);
  }

  return { entries, limit, save, updateStyle, remove };
}
