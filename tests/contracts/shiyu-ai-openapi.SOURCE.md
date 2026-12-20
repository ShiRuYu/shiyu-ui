# shiyu-ai-openapi.json 来源

- 快照来源后端：`ShiRuYu/shiyu-ai`，2026-12-20 错误可定位性四批修复后
  未提交工作区真实启动导出的 OpenAPI（`GET /v3/api-docs`），
  键排序 + oxfmt 格式化，无手工增量。
- 相对上一快照（2026-12-20，`245af06a`）path 无增删（362 条）；
  差异为 `Result` 新增 `traceId` 字段（全部响应 schema 同步新增）。
- `apps/web-naive/src/shared/api/generated/schema.ts` 由
  `scripts/contracts/generate-openapi.mjs` 从本快照生成；
  一致性用 `scripts/contracts/check-openapi-generated.mjs` 比对，
  前端调用契约用 `scripts/contracts/verify-api-contract.mjs` 校验。
