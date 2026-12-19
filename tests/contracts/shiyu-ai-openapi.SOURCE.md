# shiyu-ai-openapi.json 来源

- 快照来源后端：`ShiRuYu/shiyu-ai`，commit `2f44cb2`
  （`refactor: audit decision items, pause TTL retention, Boot 4.2.1 upgrade`，2026-12-19）。
- 快照由后端真实启动后导出的 OpenAPI（`GET /v3/api-docs`）整理而来
  （键排序 + oxfmt 格式化），无手工增量；
  `POST /api/iam/auth/send-verification-code` 已在后端导出中。
- 本次相对上一快照（`9875686`，2026-11-27）的 path 变化只有删除
  4 条已下线的 media 端点（`/api/model/media/tts`、`/translate`、
  `/image/understand`、`/image/generate`），其余差异为 schema
  描述文本随后端注释整改更新。
- `apps/web-naive/src/shared/api/generated/schema.ts` 由
  `scripts/contracts/generate-openapi.mjs` 从本快照生成；
  一致性用 `scripts/contracts/check-openapi-generated.mjs` 比对，
  前端调用契约用 `scripts/contracts/verify-api-contract.mjs` 校验。
