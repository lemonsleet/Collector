// Collector App — Stage 1: requirements clarification.
phase('阶段 1：需求分析')

const analysis = await agent(
  '你是 PM。分析 Collector App 的目标用户、真实使用场景与核心价值主张。' +
  '区分「真正可实现」与「存在平台限制」的诉求。' +
  '产出需求清单，并为每条标注优先级与依赖的外部能力。',
  { name: 'pm-requirements' }
)

const gaps = await agent(
  '你是 MAIN。针对以下需求分析，指出尚未澄清、会导致返工的点，' +
  '每个点给出可选方案与推荐理由：\n\n' + String(analysis),
  { name: 'main-gap-review' }
)

return { requirements: analysis, openQuestions: gaps }
