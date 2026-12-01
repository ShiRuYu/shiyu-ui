import type { VxeTableGridColumns } from '@vben/plugins/vxe-table';

import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { SystemRoleApi } from '#/features/iam/api';

import { useAccessStore } from '@vben/stores';

import { z } from '#/adapter/form';
import {
  useStatusColumn,
  useStatusOptions,
} from '#/features/iam/composables/use-status-options';
import { $t } from '#/locales';

/**
 * 获取查询表单的字段配置
 * 只保留后端 RolePageRequest 支持的 name：status 后端会静默忽略，
 * 搜了等于没搜（P1-3，已核实后端 RolePageRequest 除分页外只有 name）。
 */
export function useGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.role.roleName'),
    },
  ];
}

/**
 * 获取编辑表单的字段配置
 */
export function useSchema(): VbenFormSchema[] {
  const { radioOptions } = useStatusOptions();
  return [
    {
      component: 'Input',
      fieldName: 'code',
      label: $t('system.role.code'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.role.code')])),
    },
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.role.roleName'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.role.roleName')])),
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
      label: $t('system.role.status'),
    },
    {
      component: 'Input',
      componentProps: {
        maxlength: 100,
        rows: 3,
        showCount: true,
        type: 'textarea',
      },
      fieldName: 'remark',
      label: $t('system.role.remark'),
      rules: z
        .string()
        .max(100, $t('ui.formRules.maxLength', [$t('system.role.remark'), 100]))
        .optional(),
    },
  ];
}

/**
 * 获取表格列配置
 */
export function useColumns(
  onActionClick?: OnActionClickFn<SystemRoleApi.SystemRole>,
): VxeTableGridColumns<SystemRoleApi.SystemRole> {
  const accessStore = useAccessStore();
  const can = (code: string) => accessStore.accessCodes.includes(code);
  return [
    {
      field: 'id',
      title: $t('system.role.id'),
      width: 100,
    },
    {
      field: 'code',
      title: $t('system.role.code'),
      width: 150,
    },
    {
      field: 'name',
      title: $t('system.role.roleName'),
      width: 150,
    },
    // RoleVO.status 是 Integer（数字），CellTag 严格相等匹配必须用数字选项。
    useStatusColumn<SystemRoleApi.SystemRole>(
      $t('system.role.status'),
      'number',
    ),
    {
      field: 'createTime',
      title: $t('system.role.createTime'),
      width: 180,
    },
    {
      field: 'remark',
      title: $t('system.role.remark'),
    },
    {
      align: 'right',
      cellRender: {
        attrs: {
          nameField: 'name',
          nameTitle: $t('system.role.name'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          {
            code: 'assignMenu',
            show: () => can('system:role:assign'),
            text: $t('system.role.assignMenu'),
          },
          {
            code: 'assignAuthCode',
            show: () => can('system:role:assign'),
            text: $t('system.role.assignAuthCode'),
          },
          { code: 'edit', show: () => can('system:role:update') },
          { code: 'delete', show: () => can('system:role:delete') },
        ],
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('system.role.operation'),
      width: 220,
    },
  ];
}
