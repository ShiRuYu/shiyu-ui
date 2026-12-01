import Vue from '@vitejs/plugin-vue';
import VueJsx from '@vitejs/plugin-vue-jsx';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [Vue(), VueJsx()],
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'apps/web-naive/src/features/**/*.{ts,tsx,vue}',
        'apps/web-naive/src/shared/api/**/*.{ts,tsx,vue}',
        'apps/web-naive/src/router/**/*.{ts,tsx,vue}',
        'apps/web-naive/src/store/**/*.{ts,tsx,vue}',
      ],
      exclude: ['**/__tests__/**', '**/*.{test,spec}.{ts,tsx}', '**/*.d.ts'],
      reporter: ['text-summary', 'json-summary', 'json'],
    },
    environment: 'happy-dom',
    environmentOptions: {
      happyDOM: {
        settings: {
          // happy-dom v20+ disables JS evaluation by default (security fix).
          // Treat disabled script loading as success to preserve test behavior.
          handleDisabledFileLoadingAsSuccess: true,
        },
      },
    },
    exclude: [
      ...configDefaults.exclude,
      '**/e2e/**',
      '**/dist/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/node_modules/**',
      '**/{stylelint,eslint}.config.*',
      '**/{oxfmt,oxlint}.config.*',
    ],
  },
});
