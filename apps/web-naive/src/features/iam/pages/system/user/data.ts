import type { VxeTableGridColumns } from '@vben/plugins/vxe-table';

import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { SystemUserApi } from '#/features/iam/api';

import { useAccessStore } from '@vben/stores';

import { z } from '#/adapter/form';
import { optionalStrongPasswordRule } from '#/features/iam/composables/password-strength';
import {
  useStatusColumn,
  useStatusOptions,
} from '#/features/iam/composables/use-status-options';
import { getRolesForUserForm } from '#/features/iam/api';
import { $t } from '#/locales';

/**
 * 获取查询表单的字段配置
 * 只保留后端 UserPageRequest 支持的 username：nickName/status 后端会静默忽略，
 * 搜了等于没搜（P1-3，已核实后端 UserPageRequest 除分页外只有 username）。
 */
export function useGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'username',
      label: $t('system.user.username'),
    },
  ];
}

/**
 * 获取编辑表单的字段配置
 * @param options.getTenantId 角色下拉按哪个租户取：编辑时用用户自身的 tenantId，
 * 未指定时回落到当前租户（P2-11）。
 */
export function useSchema(options?: {
  getTenantId?: () => number | null | undefined;
}): VbenFormSchema[] {
  const { radioOptions } = useStatusOptions();
  return [
    {
      component: 'Input',
      fieldName: 'username',
      label: $t('system.user.username'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.user.username')])),
    },
    {
      component: 'Input',
      fieldName: 'nickName',
      label: $t('system.user.nickname'),
      defaultValue: '',
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.user.nickname')])),
    },
    {
      component: 'Input',
      componentProps: {
        type: 'password',
        showPasswordOnClick: true,
        placeholder: $t('education.user.passwordPlaceholder'),
      },
      fieldName: 'password',
      label: $t('system.user.password'),
      defaultValue: '',
      // 留空由系统生成随机密码；填了就必须符合与后端一致的强度规则
      // （≥8 位且含字母和数字，后端文案：PASSWORD_STRENGTH_MESSAGE）。
      rules: optionalStrongPasswordRule(),
      dependencies: {
        resolve: ({ values }) => ({ if: !values.id }),
        triggerFields: ['id'],
      },
    },
    {
      component: 'Input',
      fieldName: 'email',
      label: $t('system.user.email'),
      // 空字符串表示未填写：optional 只放行 undefined，须显式放行 ''
      rules: z.union([z.literal(''), z.string().email($t('ui.formRules.email'))]).optional(),
    },
    {
      component: 'Input',
      fieldName: 'address',
      label: $t('system.user.address'),
      rules: z.string().max(255).optional(),
    },
    {
      component: 'Input',
      fieldName: 'phone',
      label: $t('system.user.phone'),
      rules: z
        .union([
          z.literal(''),
          z.string().regex(/^1[3-9]\d{9}$/, $t('ui.formRules.phone')),
        ])
        .optional(),
    },
    {
      component: 'Input',
      fieldName: 'avatar',
      label: $t('system.user.avatar'),
      rules: z.string().max(500).optional(),
    },
    {
      component: 'RadioGroup',
      componentProps: {
        buttonStyle: 'solid',
        options: [
          { label: $t('system.user.sexMale'), value: '0' },
          { label: $t('system.user.sexFemale'), value: '1' },
          { label: $t('system.user.sexUnknown'), value: '2' },
        ],
        optionType: 'button',
      },
      defaultValue: '2',
      fieldName: 'gender',
      label: $t('system.user.sex'),
    },
    {
      component: 'ApiSelect',
      componentProps: {
        allowClear: true,
        api: () => {
          const tenantId = options?.getTenantId?.();
          if (tenantId === null || tenantId === undefined) {
            throw new Error('当前租户不可用');
          }
          return getRolesForUserForm(tenantId);
        },
        class: 'w-full',
        labelField: 'name',
        valueField: 'id',
        multiple: true,
      },
      fieldName: 'roleIds',
      label: $t('system.user.role'),
      // 无角色用户列表不可见且无法管理，后端同样拒绝空角色建号/保存
      rules: z
        .array(z.number())
        .min(1, $t('ui.formRules.required', [$t('system.user.role')])),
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
      label: $t('system.user.status'),
    },
    {
      component: 'RadioGroup',
      componentProps: {
        buttonStyle: 'solid',
        options: [
          { label: '保持原值', value: 'keep' },
          { label: '已验证', value: 'true' },
          { label: '未验证', value: 'false' },
        ],
        optionType: 'button',
      },
      defaultValue: 'keep',
      fieldName: 'emailVerified',
      label: '邮箱验证',
      help: '留空=保持原值；未验证账号会被拒绝登录',
    },
    {
      component: 'Input',
      componentProps: {
        maxlength: 200,
        rows: 3,
        showCount: true,
        type: 'textarea',
      },
      fieldName: 'remark',
      label: $t('system.user.remark'),
      rules: z
        .string()
        .max(200, $t('ui.formRules.maxLength', [$t('system.user.remark'), 200]))
        .optional(),
    },
  ];
}

/**
 * 获取表格列配置
 */
export function useColumns(
  onActionClick?: OnActionClickFn<SystemUserApi.SystemUser>,
): VxeTableGridColumns<SystemUserApi.SystemUser> {
  const accessStore = useAccessStore();
  const can = (code: string) => accessStore.accessCodes.includes(code);
  return [
    {
      field: 'id',
      title: 'ID',
      width: 80,
    },
    {
      field: 'username',
      title: $t('system.user.username'),
      width: 120,
    },
    {
      field: 'nickName',
      title: $t('system.user.nickname'),
      width: 120,
    },
    {
      field: 'email',
      title: $t('system.user.email'),
      width: 180,
    },
    {
      field: 'avatar',
      title: $t('system.user.avatar'),
      minWidth: 220,
      showOverflow: 'tooltip',
    },
    {
      field: 'address',
      title: $t('system.user.address'),
      minWidth: 180,
      showOverflow: 'tooltip',
    },
    {
      field: 'phone',
      title: $t('system.user.phone'),
      width: 120,
    },
    {
      field: 'remark',
      title: $t('system.user.remark'),
      minWidth: 180,
      showOverflow: 'tooltip',
    },
    {
      field: 'gender',
      formatter: ({ row }) => {
        switch (row.gender) {
          case '0': {
            return $t('system.user.sexMale');
          }
          case '1': {
            return $t('system.user.sexFemale');
          }
          default: {
            return $t('system.user.sexUnknown');
          }
        }
      },
      title: $t('system.user.sex'),
      width: 80,
    },
    {
      // 未验证行给明显标记：红色加粗 + “未验证”文案（该账号登录会被后端拒绝）
      className: ({ row }) =>
        row.emailVerified === false ? 'font-semibold text-red-500' : '',
      field: 'emailVerified',
      formatter: ({ row }) => {
        if (row.emailVerified === true) return '已验证';
        if (row.emailVerified === false) return '未验证';
        return '历史遗留';
      },
      title: '邮箱验证',
      width: 110,
    },
    useStatusColumn<SystemUserApi.SystemUser>($t('system.user.status')),
    {
      field: 'createTime',
      title: $t('system.user.createTime'),
      width: 180,
    },
    {
      align: 'right',
      cellRender: {
        attrs: {
          nameField: 'username',
          nameTitle: $t('system.user.name'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          {
            code: 'resetPassword',
            label: $t('system.user.resetPassword'),
            show: () => can('system:user:password'),
          },
          {
            code: 'assignTenant',
            label: $t('system.user.assignTenant'),
            show: () => can('system:user:update'),
          },
          { code: 'edit', show: () => can('system:user:update') },
          { code: 'delete', show: () => can('system:user:delete') },
        ],
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('system.user.operation'),
      width: 200,
    },
  ];
}
