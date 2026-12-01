import { requestClient } from '#/shared/api/request';

export namespace DictApi {
  export interface DictItem {
    cssClass?: string;
    delFlag?: number;
    dictLabel: string;
    dictSort?: number;
    dictType: string;
    dictValue: string;
    id: number;
    isDefault?: string;
    listClass?: string;
    remark?: string;
    /** 状态与后端 DictVO/DictRequest 一致：字符串 '1' 启用 / '0' 停用 */
    status: string;
  }

  /** 字典列表查询参数：后端 DictPageRequest 除分页外无任何过滤字段 */
  export interface DictPageParams {
    page?: number;
    pageSize?: number;
  }

  export interface PageResult<T> {
    items: T[];
    total: number;
  }
}

/**
 * 分页获取字典列表
 * 直接发后端真实参数名 pageNum/pageSize，不依赖拦截器改写。
 */
async function getDictPage(params: DictApi.DictPageParams = {}) {
  return requestClient.get<DictApi.PageResult<DictApi.DictItem>>(
    '/api/iam/dicts',
    {
      params: {
        pageNum: params.page ?? 1,
        pageSize: params.pageSize ?? 10,
      },
    },
  );
}

/**
 * 根据字典类型获取字典列表
 */
async function getDictByType(dictType: string) {
  return requestClient.get<DictApi.DictItem[]>(`/api/iam/dicts/type`, {
    params: { dictType },
  });
}

/**
 * 创建字典
 */
async function createDict(data: Omit<DictApi.DictItem, 'id'>) {
  return requestClient.post('/api/iam/dicts', data);
}

/**
 * 更新字典
 */
async function updateDict(id: number, data: Partial<DictApi.DictItem>) {
  return requestClient.put(`/api/iam/dicts/${id}`, data);
}

/**
 * 删除字典
 */
async function deleteDict(id: number) {
  return requestClient.delete(`/api/iam/dicts/${id}`);
}

/**
 * 批量删除字典
 */
async function batchDeleteDict(ids: number[]) {
  return requestClient.post('/api/iam/dicts/batch-delete', ids);
}

export {
  batchDeleteDict,
  createDict,
  deleteDict,
  getDictByType,
  getDictPage,
  updateDict,
};
