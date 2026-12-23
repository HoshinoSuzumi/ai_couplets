/**
 * 对联内容敏感度公开展示阈值（评分范围 0–10，越高越敏感）：
 * - 0–2：安全（含传统喜庆与无害趣味调侃），初步适合公开展示
 * - 3–4：低度敏感/存在争议，建议暂不公开或人工复核
 * - 5–10：中高度敏感/违规，不适合公开展示
 */
export const PUBLIC_DISPLAY_SENSITIVITY_THRESHOLD = 2;

export interface Couplet {
  upperLine: string;
  lowerLine: string;
  banner: string;
  summary: string;
  /** 0–10 整数敏感度评分，分值越高代表敏感风险越高 */
  sensitivity?: number;
}

export interface GeneratedCouplet extends Couplet {
  sensitivity: number;
}