import type { Couplet } from "#shared/types";

export const exampleCouplet: Couplet = {
  upperLine: "春风送暖花千树",
  lowerLine: "瑞雪迎祥福满门",
  banner: "吉祥如意",
  summary: "福",
};

export const defaultStyle = {
  blackText: true,
  cursive: false,
  invertFu: false,
  invertCouplet: false,
  replaceFu: true,
};

export type CoupletStyle = typeof defaultStyle;
export type TextField = Exclude<keyof Couplet, "sensitivity">;

export const fieldLabels = {
  upperLine: "上联",
  lowerLine: "下联",
  banner: "横批",
  summary: "斗方",
} as const;

export const fieldLimits = {
  upperLine: 12,
  lowerLine: 12,
  banner: 5,
  summary: 1,
} as const;

export interface Work {
  couplet: Couplet;
  style: CoupletStyle;
  prompt: string;
}

// Older links use Chinese field names. Only pass the four visible fields on.
export function readCouplet(value: unknown): Couplet | undefined {
  if (!value || typeof value !== "object") return;
  const data = value as Record<string, unknown>;
  const read = (key: TextField, alias: string) => {
    const raw = data[key] ?? data[alias];
    if (typeof raw !== "string") return "";
    const text = raw.trim();
    return Array.from(text).length <= fieldLimits[key] ? text : "";
  };
  const upperLine = read("upperLine", "上联");
  const lowerLine = read("lowerLine", "下联");
  const banner = read("banner", "横批");
  const summary = read("summary", "总结") || "福";
  if (!upperLine || !lowerLine || !banner) return;
  return { upperLine, lowerLine, banner, summary };
}

export function readStyle(params: URLSearchParams): CoupletStyle {
  function flag(key: string, fallback: boolean) {
    const value = params.get(key);
    return value === "true" || (value !== "false" && fallback);
  }
  return {
    blackText: flag("blackText", defaultStyle.blackText),
    cursive: flag("cursive", defaultStyle.cursive),
    invertFu: flag("invertFu", defaultStyle.invertFu),
    invertCouplet: flag("invertCouplet", defaultStyle.invertCouplet),
    replaceFu: flag("reFu", defaultStyle.replaceFu),
  };
}

export function shareUrl(page: string, work: Work) {
  const { style, couplet, prompt } = work;
  const url = new URL(page);
  url.hash = "";
  url.search = new URLSearchParams({
    ...(prompt ? { prompt } : {}),
    couplets: JSON.stringify(readCouplet(couplet)),
    invertFu: String(style.invertFu),
    invertCouplet: String(style.invertCouplet),
    blackText: String(style.blackText),
    reFu: String(style.replaceFu),
    cursive: String(style.cursive),
  }).toString();
  return url.toString();
}
