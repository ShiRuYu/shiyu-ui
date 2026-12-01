import type { PageResult } from '../model';

import { requestClient } from '#/shared/api/request';

export namespace EducationAdminExamApi {
  export interface Exam {
    id: number;
    name: string;
    type: string;
    subjectCode: string;
    grade: number;
    durationMin: number;
    totalScore: number;
    status: number;
    teacherId?: number;
    startTime?: string;
    endTime?: string;
  }
}

async function getExamList(pageNum = 1, pageSize = 10) {
  return requestClient.get<PageResult<EducationAdminExamApi.Exam>>(
    '/api/education/exam',
    { params: { pageNum, pageSize } },
  );
}

async function getExamById(id: number) {
  return requestClient.get<EducationAdminExamApi.Exam>(
    `/api/education/exam/${id}`,
  );
}

async function getExamBySubject(subjectCode: string) {
  return requestClient.get<EducationAdminExamApi.Exam[]>(
    '/api/education/exam/subject',
    {
      params: { subjectCode },
    },
  );
}

async function createExam(data: Omit<EducationAdminExamApi.Exam, 'id'>) {
  return requestClient.post('/api/education/exam', data);
}

async function updateExam(
  id: number,
  data: Partial<EducationAdminExamApi.Exam>,
) {
  return requestClient.put(`/api/education/exam/${id}`, data);
}

async function deleteExam(id: number) {
  return requestClient.delete(`/api/education/exam/${id}`);
}

async function replaceExamComposition(
  id: number,
  sections: {
    name: string;
    questions: { questionId: number; score: number }[];
  }[],
) {
  return requestClient.put(`/api/education/exam/${id}/composition`, {
    sections,
  });
}

async function publishExam(id: number) {
  return requestClient.post(`/api/education/exam/${id}/publish`);
}

export {
  createExam,
  deleteExam,
  getExamById,
  getExamBySubject,
  getExamList,
  publishExam,
  replaceExamComposition,
  updateExam,
};
