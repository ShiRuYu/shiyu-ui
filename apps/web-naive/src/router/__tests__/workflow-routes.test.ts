import { createMemoryHistory, createRouter } from 'vue-router';

import { describe, expect, it } from 'vitest';

import routes from '../routes/static/workflow';

function flattenPaths(values: typeof routes, parent = ''): string[] {
  return values.flatMap((route) => {
    const path = route.path.startsWith('/')
      ? route.path
      : `${parent}/${route.path}`;
    return [
      path,
      ...flattenPaths((route.children ?? []) as typeof routes, path),
    ];
  });
}

describe('workflow route contract', () => {
  it('merges workflow parents into existing menu hierarchy', () => {
    expect(routes.map((route) => route.name)).toEqual([
      'AppStudio',
      'KnowledgeCenter',
      'EducationCenter',
    ]);
    expect(routes.map((route) => route.name)).not.toContain(
      'EducationPractice',
    );
  });

  it('registers every non-menu workflow used by action buttons', () => {
    const paths = flattenPaths(routes);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/app-studio/apps/edit',
        '/app-studio/agents/edit',
        '/knowledge-center/index',
        '/education-center/learning/course/:id',
        '/education-center/practice/questions/:id',
        '/education-center/practice/exams',
        '/education-center/practice/exams/take/:id',
        '/education-center/practice/exams/result/:id',
        '/education-center/ai-tutor/teacher',
        '/education-center/ai-tutor/practice',
        '/education-center/ai-tutor/planner',
        '/education-center/ai-tutor/report',
      ]),
    );
  });

  it('gives learning/practice parents a component so they are not blank', () => {
    const center = routes.find((route) => route.name === 'EducationCenter');
    for (const name of ['EducationLearning', 'EducationPractice']) {
      const child = center?.children?.find((route) => route.name === name);
      expect(child?.component).toBeDefined();
    }
  });

  it('keeps workflow pages out of primary navigation', () => {
    expect(
      routes.find((route) => route.name === 'EducationCenter')?.meta,
    ).toMatchObject({ hideInTab: true });
    // 教育中心是后端菜单目录，静态路由不得带 hideInMenu，否则合并后左侧菜单无入口。
    expect(
      routes.find((route) => route.name === 'EducationCenter')?.meta?.hideInMenu,
    ).toBeUndefined();

    const visit = (route: (typeof routes)[number]) => {
      for (const child of route.children ?? []) {
        if (child.children?.length) visit(child as (typeof routes)[number]);
        else {
          expect(child.meta?.hideInMenu).toBe(true);
          expect(child.component).toBeDefined();
        }
      }
    };
    routes.forEach(visit);
  });

  it('resolves workflow URLs instead of falling through to the 404 route', () => {
    const router = createRouter({ history: createMemoryHistory(), routes });
    for (const path of [
      '/app-studio/apps/edit?new=true',
      '/app-studio/agents/edit?new=true',
      '/knowledge-center/index',
      '/education-center/learning/course/42',
      '/education-center/practice/questions/42',
      '/education-center/practice/exams',
      '/education-center/practice/exams/take/42',
      '/education-center/practice/exams/result/42',
      '/education-center/ai-tutor/teacher',
      '/education-center/ai-tutor/practice',
      '/education-center/ai-tutor/planner',
      '/education-center/ai-tutor/report',
    ]) {
      const resolved = router.resolve(path);
      expect(resolved.matched.at(-1)?.name).not.toBeUndefined();
      expect(resolved.matched.at(-1)?.name).not.toBe('FallbackNotFound');
    }
  });
});
