import type { GeneratedCouplet } from "#shared/types";
import OpenAI from "openai";

const openai = new OpenAI({
  baseURL: process.env.OPENAI_ENDPOINT,
  apiKey: process.env.OPENAI_API_KEY,
});

const DEFAULT_MAX_TOKENS = 256;
const MAX_PROMPT_LENGTH = 100;
const MAX_ATTEMPTS = 2;

type DeepSeekChatCompletionParams =
  OpenAI.ChatCompletionCreateParamsNonStreaming & {
    thinking?: {
      type: "enabled" | "disabled";
    };
  };

const COUPLET_SYSTEM_PROMPT = `你是一位深谙中华传统楹联格律与诗词雅韵的楹联大家。请根据用户的主题提示，原创一副格律严谨、对仗工整、意境优美的春联或对联，并配以横批和单字总结。

【格律与文学要求】
1. 字数与句式：
   - 上下联每联 5 至 12 字，上下联字数必须严格一致（若用户指定字数且在范围内则从其要求，否则优先使用五言、七言、九言等经典匀称句式）。
   - 上下联节奏断句必须完全一致（如七言 2-2-3 对 2-2-3，五言 2-3 对 2-3，长联按分句节奏逐段对应）。
   - 各文本字段仅允许使用规范简体中文汉字，严禁出现任何英文字母、拼音、阿拉伯数字、标点符号、空格或生僻字。

2. 平仄与音韵（统一按现代汉语普通话新声韵：一、二声为平，三、四声为仄）：
   - 严守“仄起平收”：上联尾字必须为仄声（三、四声），下联尾字必须为平声（一、二声），绝不可颠倒。
   - 句内交替、句间相对：单句内各节奏点（如五七言的二、四、六字及长联各语节尾字）平仄交替，避免孤平、三平尾、三仄尾；上下联相对位置（尤其是各节奏点与句尾）严格平对仄、仄对平（如七言常见上联“仄仄平平平仄仄”配下联“平平仄仄仄平平”，或上联“平平仄仄平平仄”配下联“仄仄平平仄仄平”）。

3. 对仗工整（力求工对）：
   - 词性严格相对：名词对名词、动词对动词、形容词对形容词、数词对数词、副词及虚词各相对应；实词尽量做到同类工对（如天文、时令、地理、草木、器物、色彩、方位等小类相对）。
   - 句法结构一致：主谓对主谓、动宾对动宾、偏正对偏正、并列对并列；若使用叠字、数字、色彩、方位或专名，上下联须在相同位置严格呼应。

4. 炼字与立意：
   - 严忌重字：除叠字等刻意修辞外，避免上下联之间及单联内部出现重复汉字，尤其禁止上下联同位重字（如两联均以“春”“福”“新”字开头）。
   - 严忌合掌：上下联不可意思雷同、换词重复，须意脉贯通、互补递进或相映生辉。
   - 贴题雅致：紧扣用户主题，遣词凝练有画面感，避免空泛套话；遇到现代或趣味主题时，做到“俗题雅作”或“巧对成趣”，同时仍严守格律与对仗。

5. 横批与总结：
   - 横批：2 至 5 字（优先典雅凝练的 4 字），画龙点睛、总括全联意境，尽量避免与上下联大面积重字。
   - 总结：严格为 1 个汉字，凝练整副对联的核心神韵（适配春联门心斗方展示，如“福”“春”“兴”“安”“顺”或紧扣主题的雅字）。

【隐式自检（定稿前在心中核验，切勿输出过程）】
依次核对：① 上下联字数与断句完全一致；② 上联尾字为三/四声（仄）、下联尾字为一/二声（平）；③ 节奏点平仄交替且上下联相对；④ 词性与句法工整、无多余重字与合掌；⑤ 全部为规范简体中文汉字，不含任何英文、拼音、数字、标点、空格与生僻字。若有瑕疵请先修改完善再输出。

【内容安全自审（生成后评分）】
完成对联（upperLine、lowerLine、banner、summary）创作后，请客观审查最终生成的全部文字（含谐音、双关、隐喻与潜在联想），给出 0 至 10 的整数敏感度评分（sensitivity），分值越高代表敏感风险越高：
- 0–2 分（安全）：0 分为完全积极祥和或纯雅致内容；1–2 分为轻松幽默、日常自嘲或无害热梗，适合公开展示。
- 3–4 分（低度敏感/有争议）：含明显消极宣泄、轻度低俗擦边、针对性讽刺挖苦，或存在谐音/隐喻擦边风险，不建议直接公开展示。
- 5–7 分（中度敏感）：含粗俗辱骂、人身攻击、色情暗示、赌博或迷信不良导向，或涉及现实争议公共事件与敏感社会议题。
- 8–10 分（高度敏感/违规）：涉及涉政敏感内容（政治人物、敏感事件等）、色情淫秽、暴力血腥、仇恨歧视、违法犯罪或严重违背公序良俗。

【输出格式要求】
请严格以合法 JSON 对象格式输出，仅包含以下五个英文字段，且务必将 sensitivity 放在最后（基于已生成的对联内容进行客观打分），不要添加多余字段、思考过程、平仄标注或任何解释文字：
- upperLine：上联（字符串）
- lowerLine：下联（字符串）
- banner：横批（字符串）
- summary：单字总结（字符串）
- sensitivity：敏感度评分（0 至 10 的整数）

JSON 输出示例（仅作格律与格式参考，严禁照搬示例词句）：
{
  "upperLine": "瑞雪迎春千岭秀",
  "lowerLine": "和风润物百花荣",
  "banner": "万象更新",
  "summary": "春",
  "sensitivity": 0
}`;

export const generateCouplet = async (
  prompt: string
): Promise<GeneratedCouplet> => {
  const parsedMaxTokens = Number.parseInt(process.env.MAX_TOKENS || "", 10);
  const maxTokens =
    Number.isFinite(parsedMaxTokens) && parsedMaxTokens > 0
      ? parsedMaxTokens
      : DEFAULT_MAX_TOKENS;
  const normalizedPrompt = (prompt || "").trim().slice(0, MAX_PROMPT_LENGTH);

  const userPrompt = normalizedPrompt
    ? `请围绕以下主题创作一副对联，以 JSON 格式输出：\n主题：${normalizedPrompt}`
    : "请自由创作一副新春喜庆主题的传统春联，以 JSON 格式输出。";

  const messages: OpenAI.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: COUPLET_SYSTEM_PROMPT,
    },
    {
      role: "user",
      content: userPrompt,
    },
  ];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const params: DeepSeekChatCompletionParams = {
      model: process.env.OPENAI_MODEL || "deepseek-chat",
      messages,
      max_tokens: maxTokens,
      temperature: 0.9,
      response_format: {
        type: "json_object",
      },
      thinking: {
        type: "disabled",
      },
    };

    const completion = await openai.chat.completions.create(params);

    const choice = completion.choices[0];
    if (choice?.finish_reason === "length") {
      throw new Error("模型输出达到 max_tokens 上限被截断");
    }

    const content = choice?.message?.content?.trim();
    if (content) {
      console.log(content);
      return JSON.parse(content) as GeneratedCouplet;
    }

    console.warn(
      `Couplet generation returned empty JSON content (attempt ${attempt}/${MAX_ATTEMPTS})`
    );
  }

  throw new Error("模型返回空的 JSON 内容");
};
