# shiyu-ai-openapi.json 来源

- 快照来源后端：`ShiRuYu/shiyu-ai`，commit `9875686`
  （`refactor: centralize field keys and platform codes`，2026-11-27）。
- 快照本身由后端导出的 OpenAPI（`GET /v3/api-docs`）整理而来；
  本次手工补的唯一增量是 `POST /api/iam/auth/send-verification-code`
  及 `SendVerificationCodeRequest` schema，字段以该 commit 下的
  `AuthController.java:257`（`sendVerificationCode`）与
  `SendVerificationCodeRequest.java` 为准：
  `channel`（EMAIL/SMS）、`recipient`、`captchaKey`、`captchaCode`，
  四个字段均为必填；响应为 `ResultBoolean`。
- 2026-12-01 补这条端点时，仓库内无 `node_modules`，
  `scripts/contracts/generate-openapi.mjs`（依赖 openapi-typescript
  与 oxfmt）无法运行，因此 `apps/web-naive/src/shared/api/generated/schema.ts`
  里对应的 `SendVerificationCodeRequest`、`sendVerificationCode`
  operation 与 path 条目是按该生成器的既有输出样式手工补齐的；
  下次 `pnpm generate:openapi` 能正常运行时请重跑一次以校验一致
  （另有 `scripts/contracts/check-openapi-generated.mjs` 可做比对）。
- 除上述一条端点外，快照其余 365 个 path 与后端 9875686 的
  OpenAPI 导出一致（见 2026-11-28 代码审核报告 P1-1）。
