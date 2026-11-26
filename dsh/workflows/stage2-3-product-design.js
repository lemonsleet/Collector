// Collector App — Stage 2/3 fan-out: product plan, design direction, technical feasibility.
// Run by MAIN. Each branch returns text; MAIN reviews and decides.

phase('阶段 2-3：产品方案 / UI 方向 / 技术可行性 并行调研')

const results = await parallel([
  () => agent(
    '你是 PM。基于项目根目录 AGENTS.md 与 docs/ 下的已有文档，' +
    '分析 Collector App 的用户需求与功能边界，产出：' +
    '(1) 核心用户问题与场景；(2) V1 必须功能清单与后续扩展清单；' +
    '(3) 每条功能的验收标准；(4) 尚未澄清的问题（给出选项与推荐）。' +
    '不要写代码，不要改动技术架构。',
    { name: 'pm-analysis' }
  ),
  () => agent(
    '你是 UI。基于项目根目录 AGENTS.md，产出 Collector App 的移动端视觉方向：' +
    '(1) 设计令牌（色彩/字号/间距/圆角/阴影）；' +
    '(2) 关键页面清单与每页的布局骨架；' +
    '(3) 每个组件必须覆盖的 加载/空/错误/离线 状态；' +
    '(4) 深色与浅色模式的差异；' +
    '(5) 无障碍基线。不要写应用代码。',
    { name: 'ui-direction' }
  ),
  () => agent(
    '你是 DEV。基于项目根目录 AGENTS.md，评估 Collector App 的技术实现路径：' +
    '(1) Expo / React Native 双端分享接收（Android Intent 与 iOS Share Extension）的可行性与所需原生代码量；' +
    '(2) expo-sqlite 本地持久化与中文全文检索方案；' +
    '(3) 后续云同步与 AI 功能的接入点；' +
    '(4) 技术风险与缓解措施。' +
    '只做调研与方案建议，不要开始写业务代码。',
    { name: 'dev-feasibility' }
  )
])

log('三条调研分支已返回，MAIN 需人工评审后再进入阶段 4')

return {
  product: results[0],
  design: results[1],
  feasibility: results[2],
  next: '人工评审三者输出，确认产品方案 / 技术架构 / V1 范围后再进入阶段 4'
}
