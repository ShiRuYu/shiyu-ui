# shiyu-ai-openapi.json 来源

- 快照来源后端：`ShiRuYu/shiyu-ai`，2026-12-20 注释重写与代码疑点修复后
  未提交工作区真实启动导出的 OpenAPI（`GET /v3/api-docs`），
  键排序 + oxfmt 格式化，无手工增量。
- 相对上一快照（`2f44cb2`，2026-12-19）path 无增删（362 条）；
  差异为 schema 描述文本随后端注释重写更新、模型/平台 `status`
  由字符串统一为数字、新增 Authorization 安全方案声明。
- `apps/web-naive/src/shared/api/generated/schema.ts` 由
  `scripts/contracts/generate-openapi.mjs` 从本快照生成；
  一致性用 `scripts/contracts/check-openapi-generated.mjs` 比对，
  前端调用契约用 `scripts/contracts/verify-api-contract.mjs` 校验。
