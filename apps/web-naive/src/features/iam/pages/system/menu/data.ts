import type { VxeTableGridColumns } from '@vben/plugins/vxe-table';

import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { SystemMenuApi } from '#/features/iam/api';

import { useAccessStore } from '@vben/stores';

import { z } from '#/adapter/form';
import {
  useStatusColumn,
  useStatusOptions,
} from '#/features/iam/composables/use-status-options';
import { getMenuList } from '#/features/iam/api';
import { $t } from '#/locales';

/**
 * 获取菜单类型选项（带颜色）
 */
export function getMenuTypeOptions() {
  return [
    {
      color: 'processing',
      label: $t('system.menu.typeCatalog'),
      value: 'catalog',
    },
    { color: 'default', label: $t('system.menu.typeMenu'), value: 'menu' },
    {
      color: 'success',
      label: $t('system.menu.typeEmbedded'),
      value: 'embedded',
    },
    { color: 'warning', label: $t('system.menu.typeLink'), value: 'link' },
  ];
}

/**
 * 菜单类型选项
 */
const menuTypeOptions = [
  { label: $t('system.menu.typeCatalog'), value: 'catalog' },
  { label: $t('system.menu.typeMenu'), value: 'menu' },
  { label: $t('system.menu.typeEmbedded'), value: 'embedded' },
  { label: $t('system.menu.typeLink'), value: 'link' },
];

export function useGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.menu.menuName'),
    },
    {
      component: 'Input',
      fieldName: 'code',
      label: $t('system.menu.code'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: menuTypeOptions,
      },
      fieldName: 'type',
      label: $t('system.menu.type'),
    },
  ];
}

/**
 * 获取编辑表单的字段配置
 * 注意：后端 MenuRequest 没有 meta 字段，表单只保留能持久化的项——
 * meta.icon/meta.keepAlive 由 toMenuRequest 映射为顶层 icon/keepAlive；
 * meta.title 已删（只保留 name，标题由 normalize 从 name 派生，见 P1-7），
 * meta.hideInMenu 已删（后端无此字段，填了也会被静默丢弃，见 P1-5）。
 */
export function useSchema(): VbenFormSchema[] {
  const { radioOptions } = useStatusOptions();
  return [
    {
      component: 'Input',
      fieldName: 'name',
      label: $t('system.menu.menuName'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.menu.menuName')])),
    },
    {
      component: 'Input',
      fieldName: 'code',
      label: $t('system.menu.code'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('system.menu.code')])),
    },
    {
      component: 'ApiTreeSelect',
      componentProps: {
        allowClear: true,
        api: getMenuList,
        class: 'w-full',
        labelField: 'name',
        valueField: 'id',
        childrenField: 'children',
      },
      fieldName: 'pid',
      label: $t('system.menu.parent'),
    },
    {
      component: 'RadioGroup',
      componentProps: {
        options: menuTypeOptions,
        optionType: 'button',
      },
      defaultValue: 'menu',
      fieldName: 'type',
      label: $t('system.menu.type'),
    },
    {
      component: 'Input',
      fieldName: 'path',
      label: $t('system.menu.path'),
    },
    {
      component: 'Input',
      fieldName: 'component',
      label: $t('system.menu.component'),
      dependencies: {
        resolve: ({ values }) => ({ if: values.type === 'menu' }),
        triggerFields: ['type'],
      },
    },
    {
      component: 'IconPicker',
      fieldName: 'meta.icon',
      label: $t('system.menu.icon'),
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: 'default', value: 'default' },
          { label: 'full-content', value: 'full-content' },
        ],
      },
      fieldName: 'layout',
      label: $t('system.menu.layout'),
      dependencies: {
        resolve: ({ values }) => ({ if: values.type === 'menu' }),
        triggerFields: ['type'],
      },
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: 'GET', value: 'GET' },
          { label: 'POST', value: 'POST' },
          { label: 'PUT', value: 'PUT' },
          { label: 'DELETE', value: 'DELETE' },
        ],
      },
      fieldName: 'method',
      label: $t('system.menu.method'),
    },
    {
      component: 'Input',
      componentProps: {
        maxlength: 200,
        rows: 3,
        showCount: true,
        type: 'textarea',
      },
      fieldName: 'description',
      label: $t('system.menu.description'),
    },
    {
      component: 'Switch',
      defaultValue: true,
      fieldName: 'show',
      label: $t('system.menu.show'),
    },
    {
      component: 'InputNumber',
      componentProps: {
        min: 0,
        precision: 0,
      },
      defaultValue: 0,
      fieldName: 'order',
      label: $t('system.menu.order'),
    },
    {
      component: 'Switch',
      defaultValue: false,
      fieldName: 'meta.keepAlive',
      label: $t('system.menu.keepAlive'),
      dependencies: {
        resolve: ({ values }) => ({ if: values.type === 'menu' }),
        triggerFields: ['type'],
      },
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
      label: $t('system.menu.status'),
    },
  ];
}

/**
 * 获取表格列配置
 */
export function useColumns(
  onActionClick?: OnActionClickFn<SystemMenuApi.SystemMenu>,
): VxeTableGridColumns<SystemMenuApi.SystemMenu> {
  const accessStore = useAccessStore();
  const can = (code: string) => accessStore.accessCodes.includes(code);
  return [
    {
      align: 'left',
      field: 'meta.title',
      fixed: 'left',
      title: $t('system.menu.menuTitle'),
      treeNode: true,
      width: 220,
    },
    {
      field: 'meta.icon',
      title: $t('system.menu.icon'),
      width: 80,
      slots: { default: 'icon' },
    },
    {
      align: 'center',
      cellRender: { name: 'CellTag', options: getMenuTypeOptions() },
      field: 'type',
      title: $t('system.menu.type'),
      width: 100,
    },
    {
      field: 'path',
      title: $t('system.menu.path'),
      width: 150,
    },
    {
      field: 'component',
      // embedded/link 的 iframeSrc/link 后端没有对应字段、表单也填不了，
      // 该列原来恒为空，具有误导性，现只展示后端真实返回的 component。
      formatter: ({ row }) => row.component ?? '',
      minWidth: 150,
      title: $t('system.menu.component'),
    },
    // MenuVO.status 是 Integer（数字），CellTag 严格相等匹配必须用数字选项。
    useStatusColumn<SystemMenuApi.SystemMenu>(
      $t('system.menu.status'),
      'number',
    ),
    {
      align: 'right',
      cellRender: {
        attrs: {
          nameField: 'name',
          nameTitle: $t('system.menu.name'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: [
          {
            code: 'append',
            show: () => can('system:menu:create'),
            text: $t('system.menu.appendChild'),
          },
          { code: 'edit', show: () => can('system:menu:update') },
          { code: 'delete', show: () => can('system:menu:delete') },
        ],
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('system.menu.operation'),
      width: 200,
    },
  ];
}
