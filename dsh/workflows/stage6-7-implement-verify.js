// Collector App — Stage 6/7: implement then independently verify.
// DEV implements, QA verifies independently. MAIN integrates.

phase('阶段 6-7：实现 → 独立验证')

const impl = await agent(
  '你是 DEV。任务：' + (args.task || '按 TASKS.md 中标记为进行中的任务实现该模块') + '。' +
  '要求：严格遵守项目 AGENTS.md 的工程规范；' +
  '完成实现后运行类型检查、lint 与测试，并报告你实际执行的命令与结果。',
  { name: 'dev-implementation' }
)

log('实现完成，转交 QA 独立验证（QA 不参考 DEV 的结论）')

const verdict = await agent(
  '你是 QA。DEV 声称完成了以下工作：\n\n' + String(impl) + '\n\n' +
  '请独立验证：读取实际代码与测试，运行类型检查与测试套件，' +
  '对照 docs/PRD.md 的验收标准逐条核对。' +
  '不要采信 DEV 的自我报告——以你实际运行的结果为准。' +
  '输出：通过项、失败项（含复现步骤）、未验证项。',
  { name: 'qa-verification' }
)

return {
  implementation: impl,
  verification: verdict,
  next: 'MAIN 复核 QA 结论后更新 TASKS.md 与 CHANGELOG.md'
}
