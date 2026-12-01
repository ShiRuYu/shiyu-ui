import type { VbenFormSchema } from '#/adapter/form';

import { z } from '#/adapter/form';
import { $t } from '#/locales';

/**
 * 注意：列表页是手写分组视图（NDataTable + NCollapse），不用 vxe 的
 * useGridFormSchema/useColumns，那两个函数是死代码，已删除；
 * 这里只保留新建/编辑表单用的 useSchema。
 */
export function useSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'code',
      label: $t('system.authCode.code'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.authCode.code')])),
    },
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.authCode.name'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.authCode.name')])),
    },
  ];
}
