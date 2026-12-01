import { reactive, ref } from 'vue';

/**
 * 远程分页列表的公共状态：`pagination` 可直接绑到 `NDataTable`，
 * `total` 由加载函数回填；加载完成后调 `clampPage()`，空间切换或删到
 * 页末时不把用户停在空页上。返回 `true` 表示页码被钳制过，
 * 调用方应再加载一次。
 */
export function usePagedList(initialPageSize = 10) {
  const pagination = reactive({ page: 1, pageSize: initialPageSize });
  const total = ref(0);

  function clampPage() {
    const maxPage = Math.max(
      1,
      Math.ceil(total.value / pagination.pageSize),
    );
    if (pagination.page > maxPage) {
      pagination.page = maxPage;
      return true;
    }
    return false;
  }

  function resetPage() {
    pagination.page = 1;
  }

  return { clampPage, pagination, resetPage, total };
}
