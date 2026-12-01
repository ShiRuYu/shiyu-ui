import type { VxeTableGridColumns } from '@vben/plugins/vxe-table';

import type { VbenFormSchema } from '#/adapter/form';
import type { OnActionClickFn } from '#/adapter/vxe-table';
import type { EducationQuestionApi } from '#/features/education/api';

import { z } from '#/adapter/form';
import { getSubjectOptions } from '#/features/education/api';
import { $t } from '#/locales';

export function useGridFormSchema(): VbenFormSchema[] {
  return [
    {
      component: 'ApiSelect',
      componentProps: {
        allowClear: true,
        api: getSubjectOptions,
        class: 'w-full',
        labelField: 'name',
        valueField: 'code',
      },
      fieldName: 'subjectCode',
      label: $t('education.question.subjectCode'),
    },
    {
      component: 'InputNumber',
      componentProps: {
        clearable: true,
        class: 'w-full',
        min: 1,
      },
      fieldName: 'grade',
      label: $t('education.course.grade'),
    },
  ];
}

export function useSchema(): VbenFormSchema[] {
  return [
    {
      component: 'Input',
      fieldName: 'code',
      label: $t('education.question.code'),
    },
    {
      component: 'Input',
      fieldName: 'title',
      label: $t('education.question.questionTitle'),
      rules: z
        .string()
        .min(
          1,
          $t('ui.formRules.required', [$t('education.question.questionTitle')]),
        ),
    },
    {
      component: 'Select',
      fieldName: 'type',
      label: $t('education.question.type'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('education.question.type')])),
      componentProps: {
        options: [
          { label: $t('education.question.typeChoice'), value: 'CHOICE' },
          { label: $t('education.question.typeFill'), value: 'FILL' },
          { label: $t('education.question.typeSolve'), value: 'SOLVE' },
          { label: $t('education.question.typeJudge'), value: 'JUDGE' },
          { label: $t('education.question.typeEssay'), value: 'ESSAY' },
          {
            label: $t('education.question.typeExperiment'),
            value: 'EXPERIMENT',
          },
        ],
      },
    },
    {
      component: 'Select',
      fieldName: 'purpose',
      label: '题目用途',
      rules: z.string().min(1, '请选择题目用途'),
      componentProps: {
        options: [
          { label: '公开练习', value: 'PRACTICE' },
          { label: '保密考试', value: 'EXAM_PRIVATE' },
        ],
      },
    },
    {
      component: 'ApiSelect',
      componentProps: {
        allowClear: true,
        api: getSubjectOptions,
        class: 'w-full',
        labelField: 'name',
        valueField: 'code',
      },
      fieldName: 'subjectCode',
      label: $t('education.question.subjectCode'),
      rules: z
        .string()
        .min(
          1,
          $t('ui.formRules.required', [$t('education.question.subjectCode')]),
        ),
    },
    {
      component: 'InputNumber',
      fieldName: 'grade',
      label: $t('education.course.grade'),
      rules: z
        .number()
        .min(1, $t('ui.formRules.required', [$t('education.course.grade')])),
    },
    {
      component: 'Select',
      fieldName: 'difficulty',
      label: $t('education.question.difficulty'),
      rules: z
        .number()
        .min(
          1,
          $t('ui.formRules.required', [$t('education.question.difficulty')]),
        ),
      componentProps: {
        options: [
          { label: $t('education.question.difficultyBasic'), value: 1 },
          { label: $t('education.question.difficultyMedium'), value: 2 },
          { label: $t('education.question.difficultyHard'), value: 3 },
          { label: $t('education.question.difficultyCompetition'), value: 4 },
        ],
      },
    },
    {
      component: 'Input',
      fieldName: 'abilityDimension',
      label: $t('education.question.abilityDimension'),
    },
    {
      component: 'Input',
      componentProps: {
        type: 'textarea',
        rows: 3,
        placeholder: '["A. …", "B. …", "C. …", "D. …"]',
      },
      fieldName: 'options',
      label: $t('education.question.options'),
      rules: z
        .string()
        .optional()
        .refine(
          (value) => {
            const text = (value || '').trim();
            if (!text) return true;
            try {
              const parsed: unknown = JSON.parse(text);
              return (
                Array.isArray(parsed) &&
                parsed.length >= 2 &&
                parsed.length <= 26 &&
                parsed.every(
                  (item) =>
                    typeof item === 'string' && item.trim().length > 0,
                )
              );
            } catch {
              return false;
            }
          },
          '选项须为 2–26 项非空字符串的 JSON 数组',
        ),
    },
    {
      component: 'Input',
      componentProps: { type: 'textarea', rows: 3 },
      fieldName: 'answer',
      label: $t('education.question.answer'),
      rules: z
        .string()
        .min(1, $t('ui.formRules.required', [$t('education.question.answer')])),
    },
    {
      component: 'Input',
      componentProps: { type: 'textarea', rows: 3 },
      fieldName: 'analysis',
      label: $t('education.question.analysis'),
    },
    {
      component: 'Input',
      fieldName: 'tags',
      label: $t('education.question.tags'),
    },
  ];
}

export function useColumns(
  onActionClick?: OnActionClickFn<EducationQuestionApi.Question>,
): VxeTableGridColumns<EducationQuestionApi.Question> {
  return [
    { field: 'id', title: 'ID', width: 80 },
    { field: 'code', title: $t('education.question.code'), width: 120 },
    { field: 'type', title: $t('education.question.type'), width: 100 },
    { field: 'purpose', title: '题目用途', width: 110 },
    {
      field: 'title',
      title: $t('education.question.questionTitle'),
      width: 250,
    },
    {
      field: 'subjectCode',
      title: $t('education.question.subjectCode'),
      width: 100,
    },
    {
      field: 'difficulty',
      title: $t('education.question.difficulty'),
      width: 80,
    },
    {
      field: 'usedCount',
      title: $t('education.question.usedCount'),
      width: 100,
    },
    {
      align: 'right',
      cellRender: {
        attrs: {
          nameField: 'code',
          nameTitle: $t('education.question.name'),
          onClick: onActionClick,
        },
        name: 'CellOperation',
        options: ['edit', 'delete'],
      },
      field: 'operation',
      fixed: 'right',
      headerAlign: 'center',
      showOverflow: false,
      title: $t('common.operation'),
      width: 150,
    },
  ];
}
