import { message } from '#/adapter/naive';
import { $t } from '#/locales';

/**
 * vxe grid proxy query 入参归一化：过滤空搜索值，并把
 * currentPage/pageSize 映射为后端分页参数 page/pageSize
 *（各 facade 再把 page 转成后端实际用的 pageNo）。
 */
export function normalizeGridQuery(
  params: { page?: { currentPage?: number; pageSize?: number } },
  formValues?: Record<string, unknown>,
) {
  const search = Object.fromEntries(
    Object.entries(formValues || {}).filter(
      ([, v]) => v !== '' && v !== null && v !== undefined,
    ),
  );
  return {
    page: params.page?.currentPage || 1,
    pageSize: params.page?.pageSize || 10,
    ...search,
  };
}

/**
 * 列表行删除的 loading / 成功 / 失败提示；成功后刷新列表。
 * 两处列表页（模型、平台）共用，行为保持一致。
 */
export async function deleteGridRow(options: {
  deleteFn: (id: number) => Promise<unknown>;
  deletingMessage: string;
  id: number;
  name: string;
  refresh: () => void;
}) {
  const hideLoading = message.loading(options.deletingMessage, {
    duration: 0,
  });
  try {
    await options.deleteFn(options.id);
    message.success($t('ui.actionMessage.deleteSuccess', [options.name]));
    options.refresh();
  } catch {
    message.error($t('ui.actionMessage.deleteFailed'));
  } finally {
    hideLoading.destroy();
  }
}
