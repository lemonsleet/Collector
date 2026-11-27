/**
 * Controlled tag vocabulary (ARCHITECTURE §5). AI may only pick from here.
 *
 * The list is a product parameter, not a model prompt detail: M0 §8.1 measured
 * the model inventing tags ("影视", "数码") and over-using one ("生活记录"),
 * so anything outside this list is dropped from the item and queued for
 * confirmation instead (ARCHITECTURE §9.3-3).
 *
 * Adding a tag here is a behaviour change: previously queued items keep their
 * pending rows until the next re-organize.
 */
export const TAG_VOCABULARY = [
  // Engineering
  "llm",
  "agent",
  "rag",
  "prompt",
  "react-native",
  "typescript",
  "javascript",
  "python",
  "rust",
  "go",
  "sqlite",
  "前端",
  "后端",
  "移动端",
  "数据库",
  "网络协议",
  "安全",
  "开源",
  "源码阅读",
  "重构",
  "测试",
  "性能优化",
  "架构设计",
  "编译器",
  "操作系统",
  "分布式",
  "并发",
  "数据结构",
  "机器学习",
  "深度学习",
  // AI / study
  "大模型",
  "多模态",
  "微调",
  "向量检索",
  "算法",
  "教程",
  "论文",
  "面试",
  "踩坑",
  "英语",
  "数学",
  "读书",
  // Work / craft
  "效率工具",
  "工具测评",
  "独立开发",
  "产品设计",
  "用户体验",
  "职场",
  // Culture / life
  "科普",
  "历史",
  "心理学",
  "游戏",
  "音乐",
  "电影",
  "动漫",
  "摄影",
  "美食",
  "旅行",
  "健康",
  "理财",
] as const;

export const TAG_VOCABULARY_SET: ReadonlySet<string> = new Set(TAG_VOCABULARY);

/** Summary truncation limit in characters (ARCHITECTURE §9.3-4). */
export const SUMMARY_MAX_LENGTH = 120;

/** body_text is truncated to 20 KB on insert (ARCHITECTURE §3.2). */
export const BODY_TEXT_MAX_BYTES = 20 * 1024;
