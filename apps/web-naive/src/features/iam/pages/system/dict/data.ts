import type { VxeTableGridColumns } from '@vben/plugins/vxe-table';

import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { DictApi } from '#/features/iam/api';

import { useAccessStore } from '@vben/stores';

import { z } from '#/adapter/form';
import {
  useStatusColumn,
  useStatusOptions,
} from '#/features/iam/composables/use-status-options';
import { $t } from '#/locales';

/**
 * 搜索表单：后端 DictPageRequest 除分页外没有任何过滤字段，
 * dictType/dictLabel 搜了等于没搜（P1-3，已核实后端），故不渲染搜索项。
 */
export function useGridFormSchema(): VbenFormSchema[] {
  return [];
}

export function useSchema(): VbenFormSchema[] {
  const { radioOptions } = useStatusOptions();
  return [
    {
      component: 'Input',
      fieldName: 'dictType',
      label: $t('system.dict.dictType'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.dict.dictType')])),
    },
    {
      component: 'Input',
      fieldName: 'dictLabel',
      label: $t('system.dict.dictLabel'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.dict.dictLabel')])),
    },
    {
      component: 'Input',
      fieldName: 'dictValue',
      label: $t('system.dict.dictValue'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.dict.dictValue')])),
    },
    {
      component: 'InputNumber',
      componentProps: { min: 0 },
      defaultValue: 0,
      fieldName: 'dictSort',
      label: $t('system.dict.dictSort'),
    },
    {
      component: 'RadioGroup',
      componentProps: {
        buttonStyle: 'solid',
        options: radioOptions,
        optionType: 'button',
      },
      defaultValue: '1',
      fieldName: 'status',
      label: $t('common.status'),
    },
    {
      component: 'Input',
      componentProps: { maxlength: 200, rows: 3, type: 'textarea' },
      fieldName: 'remark',
      label: $t('system.dict.remark'),
    },
  ];
}

export function useColumns(
  onActionClick?: OnActionClickFn<DictApi.DictItem>,
): VxeTableGridColumns<DictApi.DictItem> {
  const accessStore = useAccessStore();
  const can = (code: string) => accessStore.accessCodes.includes(code);
  return [
    { type: 'checkbox', width: 50 },
    { field: 'id', title: 'ID', width: 80 },
    { field: 'dictType', title: $t('system.dict.dictType'), width: 150 },
    { field: 'dictLabel', title: $t('system.dict.dictLabel'), width: 150 },
    { field: 'dictValue', title: $t('system.dict.dictValue'), width: 150 },
    { field: 'dictSort', title: $t('system.dict.dictSort'), width: 80 },
    useStatusColumn<DictApi.DictItem>($t('common.status')),
    { field: 'remark', title: $t('system.dict.remark') },
    {
      align: 'right',
      cellRender: {
        attrs: {
          nameField: 'dictLabel',
          nameTitle: $t('system.dict.name'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          { code: 'edit', show: () => can('system:dict:update') },
          { code: 'delete', show: () => can('system:dict:delete') },
        ],
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('system.role.operation'),
      width: 150,
    },
  ];
}
