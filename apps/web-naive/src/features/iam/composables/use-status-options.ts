import type { VxeTableGridColumns } from '@vben/plugins/vxe-table';

import { $t } from '#/locales';

/**
 * 状态类字段的公共选项（三处以上 data.ts 原先各自手写同一份）。
 * 取值分两种口径（后端 VO 与 Request 并不一致）：
 * - 字符串 '1'/'0'：UserVO/DictVO 的 status，以及全部 Request 的 status 入参；
 * - 数字 1/0：RoleVO/MenuVO/TenantVO 的 status（CellTag 用严格相等匹配，
 *   数字配字符串选项会退化成灰色裸值）。
 */
export function useStatusOptions() {
  return {
    /** 表格 CellTag 展示用（字符串口径：用户 / 字典） */
    tagOptions: [
      { color: 'success', label: $t('common.normal'), value: '1' },
      { color: 'error', label: $t('common.disabled'), value: '0' },
    ] as Array<{
      color: 'error' | 'success';
      label: string;
      value: string;
    }>,
    /** 表格 CellTag 展示用（数字口径：角色 / 菜单 / 租户） */
    numericTagOptions: [
      { color: 'success', label: $t('common.normal'), value: 1 },
      { color: 'error', label: $t('common.disabled'), value: 0 },
    ] as Array<{
      color: 'error' | 'success';
      label: string;
      value: number;
    }>,
    /** 编辑表单 RadioGroup 用（提交时一律转字符串，见各 form.vue） */
    radioOptions: [
      { label: $t('common.normal'), value: '1' },
      { label: $t('common.disabled'), value: '0' },
    ],
    /** 搜索表单 RadioGroup 用（多一个“全部”） */
    searchOptions: [
      { label: $t('common.all'), value: '' },
      { label: $t('common.normal'), value: '1' },
      { label: $t('common.disabled'), value: '0' },
    ],
  };
}

/**
 * 状态列（CellTag 展示）。
 * @param title 列标题
 * @param valueType 取值口径：'string'（用户/字典）或 'number'（角色/菜单/租户）
 */
export function useStatusColumn<T>(
  title?: string,
  valueType: 'number' | 'string' = 'string',
) {
  const { numericTagOptions, tagOptions } = useStatusOptions();
  return {
    cellRender: {
      name: 'CellTag',
      options: valueType === 'number' ? numericTagOptions : tagOptions,
    },
    field: 'status',
    title: title ?? $t('common.status'),
    width: 100,
  } as NonNullable<VxeTableGridColumns<T>>[number];
}
