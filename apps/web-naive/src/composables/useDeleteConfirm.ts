import { dialog, message } from '#/adapter/naive';
import { $t } from '#/locales';

export function useDeleteConfirm<T extends { [key: string]: any; id: number }>(
  deleteFn: (id: number) => Promise<any>,
  options?: {
    loadingText?: string;
    nameField?: keyof T;
    onSuccess?: () => void;
    successText?: string;
  },
) {
  const {
    nameField = 'name' as keyof T,
    onSuccess,
    loadingText,
    successText,
  } = options ?? {};

  return async (row: T) => {
    // 先弹二次确认，点“删除”才调删除接口；取消则什么都不做。
    dialog.warning({
      title: $t('common.delete'),
      content: $t('ui.actionMessage.deleteConfirm'),
      positiveText: $t('common.confirm'),
      negativeText: $t('common.cancel'),
      onPositiveClick: async () => {
        const h = message.loading(loadingText ?? $t('common.deleting'), {
          duration: 0,
        });
        try {
          await deleteFn(row.id);
          message.success(
            successText ??
              $t('ui.actionMessage.deleteSuccess', [
                String(row[nameField] ?? row.id),
              ]),
          );
          onSuccess?.();
        } catch (error: any) {
          message.error(error?.message ?? $t('common.deleteFailed'));
        } finally {
          h.destroy();
        }
      },
    });
  };
}
