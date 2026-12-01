import type { PageResult } from '../model';

import { requestClient } from '#/shared/api/request';

export namespace EducationSubjectApi {
  export interface Subject {
    id: number;
    code: string;
    name: string;
    gradeLevel: string;
    icon: string;
    sortOrder: number;
  }
}

async function getSubjectList(pageNum = 1, pageSize = 10) {
  return requestClient.get<PageResult<EducationSubjectApi.Subject>>(
    '/api/education/subject',
    {
      params: { pageNum, pageSize },
    },
  );
}

async function createSubject(data: Omit<EducationSubjectApi.Subject, 'id'>) {
  return requestClient.post('/api/education/subject', data);
}

async function updateSubject(
  id: number,
  data: Partial<EducationSubjectApi.Subject>,
) {
  return requestClient.put(`/api/education/subject/${id}`, data);
}

async function deleteSubject(id: number) {
  return requestClient.delete(`/api/education/subject/${id}`);
}

async function getSubjectOptions() {
  const result = await getSubjectList(1, 1000);
  return (result?.items || []).map((s) => ({
    id: s.id,
    name: s.name,
    code: s.code,
  }));
}

export {
  createSubject,
  deleteSubject,
  getSubjectList,
  getSubjectOptions,
  updateSubject,
};
