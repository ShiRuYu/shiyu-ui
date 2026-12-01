import type { components } from '#/shared/api/generated/schema';

import { requestClient } from '#/shared/api/request';

/**
 * 分析层类型直接取已生成的 OpenAPI schema（`shared/api/generated/schema.ts`），
 * 不再手写：后端线格式以快照为准。
 */
export namespace EducationAnalyticsApi {
  export type OverviewResponse = components['schemas']['OverviewResponse'];
  export type AbilityRadarResponse =
    components['schemas']['AbilityRadarResponse'];
  export type WeakPointResponse = components['schemas']['WeakPointResponse'];
  export type TrendResponse = components['schemas']['TrendResponse'];
  export type StudyRecordResponse =
    components['schemas']['StudyRecordResponse'];
  export type StudyRecordRequest =
    components['schemas']['StudyRecordRequest'];
}

async function getOverview(studentId: number) {
  return requestClient.get<EducationAnalyticsApi.OverviewResponse>(
    '/api/education/analytics/overview',
    { params: { studentId } },
  );
}

async function getAbilityRadar(studentId: number, knowledgeId: number) {
  return requestClient.get<EducationAnalyticsApi.AbilityRadarResponse>(
    '/api/education/analytics/ability-radar',
    { params: { studentId, knowledgeId } },
  );
}

async function getWeakPoints(studentId: number) {
  return requestClient.get<EducationAnalyticsApi.WeakPointResponse[]>(
    '/api/education/analytics/weak-points',
    { params: { studentId } },
  );
}

async function getTrend(studentId: number) {
  return requestClient.get<EducationAnalyticsApi.TrendResponse>(
    '/api/education/analytics/trend',
    { params: { studentId } },
  );
}

async function getStudyRecords(studentId: number) {
  return requestClient.get<EducationAnalyticsApi.StudyRecordResponse[]>(
    '/api/education/analytics/records',
    { params: { studentId } },
  );
}

async function getStudyRecordsByKnowledge(
  studentId: number,
  knowledgeId: number,
) {
  return requestClient.get<EducationAnalyticsApi.StudyRecordResponse[]>(
    '/api/education/analytics/records/knowledge',
    { params: { studentId, knowledgeId } },
  );
}

async function createStudyRecord(
  data: EducationAnalyticsApi.StudyRecordRequest,
) {
  return requestClient.post('/api/education/analytics/record-create', data);
}

export {
  createStudyRecord,
  getAbilityRadar,
  getOverview,
  getStudyRecords,
  getStudyRecordsByKnowledge,
  getTrend,
  getWeakPoints,
};
