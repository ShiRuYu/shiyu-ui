import type { PageResult } from '../model';

import { requestClient } from '#/shared/api/request';

export namespace EducationResourceApi {
  export interface Resource {
    id: number;
    name: string;
    type: string;
    url: string;
    subjectCode: string;
    grade: number;
    difficulty: number;
    coverUrl: string;
    description: string;
    viewCount: number;
  }
}

async function getResourceList(pageNum = 1, pageSize = 10) {
  return requestClient.get<PageResult<EducationResourceApi.Resource>>(
    '/api/education/resource',
    {
      params: { pageNum, pageSize },
    },
  );
}

async function createResource(data: Omit<EducationResourceApi.Resource, 'id'>) {
  return requestClient.post('/api/education/resource', data);
}

async function updateResource(
  id: number,
  data: Partial<EducationResourceApi.Resource>,
) {
  return requestClient.put(`/api/education/resource/${id}`, data);
}

async function deleteResource(id: number) {
  return requestClient.delete(`/api/education/resource/${id}`);
}

export {
  createResource,
  deleteResource,
  getResourceList,
  updateResource,
};
