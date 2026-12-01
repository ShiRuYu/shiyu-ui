import type { VxeTableGridColumns } from '@vben/plugins/vxe-table';

import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { SystemTenantApi } from '#/features/iam/api';

import { useAccessStore } from '@vben/stores';

import { z } from '#/adapter/form';
import { strongPasswordRule } from '#/features/iam/composables/password-strength';
import {
  useStatusColumn,
  useStatusOptions,
} from '#/features/iam/composables/use-status-options';
import { getTenantTreeOptions } from '#/features/iam/api';
import { $t } from '#/locales';

export function useGridFormSchema(): VbenFormSchema[] {
  const { searchOptions } = useStatusOptions();
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.tenant.tenantName'),
    },
    {
      component: 'Input',
      fieldName: 'code',
      label: $t('system.tenant.tenantCode'),
    },
    {
      component: 'RadioGroup',
      componentProps: {
        buttonStyle: 'solid',
        options: searchOptions,
        optionType: 'button',
      },
      defaultValue: '',
      fieldName: 'status',
      label: $t('system.tenant.status'),
    },
  ];
}

export function useSchema(): VbenFormSchema[] {
  const { radioOptions } = useStatusOptions();
  return [
    {
      component: 'ApiTreeSelect',
      componentProps: {
        allowClear: true,
        api: getTenantTreeOptions,
        class: 'w-full',
        labelField: 'name',
        valueField: 'id',
        childrenField: 'children',
        resultField: 'items',
      },
      fieldName: 'parentId',
      label: $t('system.tenant.parentTenant'),
    },
    {
      component: 'Input',
      fieldName: 'code',
      label: $t('system.tenant.tenantCode'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.tenant.tenantCode')])),
    },
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.tenant.tenantName'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.tenant.tenantName')])),
    },
    {
      component: 'Input',
      fieldName: 'contactName',
      label: $t('system.tenant.contactName'),
    },
    {
      component: 'Input',
      fieldName: 'contactPhone',
      label: $t('system.tenant.contactPhone'),
    },
    {
      component: 'Input',
      fieldName: 'address',
      label: $t('system.tenant.address'),
    },
    {
      component: 'Input',
      fieldName: 'domain',
      label: $t('system.tenant.domain'),
    },
    {
      component: 'Input',
      fieldName: 'intro',
      label: $t('system.tenant.intro'),
    },
    {
      component: 'Input',
      componentProps: {
        disabled: true,
      },
      defaultValue: 'tenant_super',
      dependencies: {
        resolve: ({ values }) => ({ if: !values.id }),
        triggerFields: ['id'],
      },
      fieldName: 'adminRoleCode',
      label: $t('system.tenant.adminRoleCode'),
    },
    {
      component: 'Input',
      defaultValue: $t('system.tenant.defaultAdminRoleName'),
      dependencies: {
        resolve: ({ values }) => ({ if: !values.id }),
        triggerFields: ['id'],
      },
      fieldName: 'adminRoleName',
      label: $t('system.tenant.adminRoleName'),
      rules: z
        .string()
        .min(
          1,
          $t('ui.formRules.required', [$t('system.tenant.adminRoleName')]),
        ),
    },
    {
      component: 'Input',
      dependencies: {
        resolve: ({ values }) => ({ if: !values.id }),
        triggerFields: ['id'],
      },
      fieldName: 'adminUsername',
      label: $t('system.tenant.adminUsername'),
    },
    {
      component: 'Input',
      componentProps: {
        showPasswordOnClick: true,
        type: 'password',
      },
      dependencies: {
        resolve: ({ values }) => ({ if: !values.id }),
        triggerFields: ['id'],
      },
      fieldName: 'adminPassword',
      label: $t('system.tenant.adminPassword'),
      // 与后端 PasswordStrengthValidator 同口径（≥8 位且含字母和数字）；
      // 原先 onConfirm 里手工判 length < 6 已删，统一走这条 zod 规则。
      rules: strongPasswordRule(),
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
      label: $t('system.tenant.status'),
    },
  ];
}

export function useColumns(
  onActionClick?: OnActionClickFn<SystemTenantApi.SystemTenant>,
): VxeTableGridColumns<SystemTenantApi.SystemTenant> {
  const accessStore = useAccessStore();
  const can = (code: string) => accessStore.accessCodes.includes(code);
  return [
    {
      field: 'code',
      title: $t('system.tenant.tenantCode'),
      width: 120,
      treeNode: true,
    },
    {
      field: 'name',
      title: $t('system.tenant.tenantName'),
      width: 150,
    },
    {
      field: 'contactName',
      title: $t('system.tenant.contactName'),
      width: 120,
    },
    {
      field: 'contactPhone',
      title: $t('system.tenant.contactPhone'),
      width: 140,
    },
    {
      field: 'domain',
      title: $t('system.tenant.domain'),
      width: 180,
    },
    // TenantVO.status 是 Integer（数字），CellTag 严格相等匹配必须用数字选项。
    useStatusColumn<SystemTenantApi.SystemTenant>(
      $t('system.tenant.status'),
      'number',
    ),
    {
      align: 'right',
      cellRender: {
        attrs: {
          nameField: 'name',
          nameTitle: $t('system.tenant.name'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          { code: 'edit', show: () => can('system:tenant:update') },
          { code: 'delete', show: () => can('system:tenant:delete') },
        ],
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('system.tenant.operation'),
      width: 160,
    },
  ];
}
