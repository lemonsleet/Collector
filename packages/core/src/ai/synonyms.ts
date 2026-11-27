import type { CategoryL1 } from "../entities";

/**
 * L1 synonym table used before verifying the controlled vocabulary
 * (ARCHITECTURE §9.3-2). Keys are lower-cased, trimmed model output.
 *
 * Seeds come from the M0 §8.1 samples ("游戏" was the observed out-of-vocabulary
 * category) plus the obvious neighbouring labels a Chinese model reaches for.
 * Mapping an unknown label is not the same as trusting it: anything absent here
 * and outside CATEGORY_L1_VALUES still falls back to 待定.
 */
export const CATEGORY_L1_SYNONYMS: Readonly<Record<string, CategoryL1>> = {
  // 娱乐
  游戏: "娱乐",
  影视: "娱乐",
  综艺: "娱乐",
  音乐: "娱乐",
  动漫: "娱乐",
  动画: "娱乐",
  视频: "娱乐",
  体育: "娱乐",
  entertainment: "娱乐",
  // 技术
  科技: "技术",
  数码: "技术",
  编程: "技术",
  开发: "技术",
  软件: "技术",
  计算机: "技术",
  人工智能: "技术",
  ai: "技术",
  互联网: "技术",
  tech: "技术",
  technology: "技术",
  programming: "技术",
  // 学习
  知识: "学习",
  教育: "学习",
  考试: "学习",
  考研: "学习",
  课程: "学习",
  科普: "学习",
  study: "学习",
  learning: "学习",
  // 生活
  日常: "生活",
  生活记录: "生活",
  美食: "生活",
  旅行: "生活",
  健康: "生活",
  运动: "生活",
  情感: "生活",
  vlog: "生活",
  life: "生活",
  // 灵感
  设计: "灵感",
  创意: "灵感",
  艺术: "灵感",
  写作: "灵感",
  思考: "灵感",
  design: "灵感",
  inspiration: "灵感",
  // 购物
  好物: "购物",
  种草: "购物",
  优惠: "购物",
  测评: "购物",
  购买: "购物",
  shopping: "购物",
  // 待定
  其他: "待定",
  其它: "待定",
  综合: "待定",
  未知: "待定",
  other: "待定",
  others: "待定",
  misc: "待定",
};

/**
 * Tag alias table (normalized -> canonical vocabulary entry), applied before
 * the vocabulary check. Keys use the same normalization as normalizeTag().
 */
export const TAG_SYNONYMS: Readonly<Record<string, string>> = {
  大语言模型: "llm",
  "large language model": "llm",
  语言模型: "llm",
  智能体: "agent",
  "ai agent": "agent",
  检索增强: "rag",
  检索增强生成: "rag",
  检索增强生成rag: "rag",
  提示词: "prompt",
  提示工程: "prompt",
  "prompt engineering": "prompt",
  "react native": "react-native",
  rn: "react-native",
  sqlite3: "sqlite",
  性能调优: "性能优化",
  "性能优化技巧": "性能优化",
  架构: "架构设计",
  系统设计: "架构设计",
  避坑: "踩坑",
  踩过的坑: "踩坑",
  工具评测: "工具测评",
  测评: "工具测评",
  影视: "电影",
  影片: "电影",
  游戏攻略: "游戏",
  编程入门: "教程",
  思维方式: "读书",
};
