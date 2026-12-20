import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// 画面の部品テスト（*.test.tsx）は先頭の「@vitest-environment jsdom」で jsdom を使う。
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      globals: true,
      include: ['tests/**/*.test.{ts,tsx}'],
      testTimeout: 60_000,
      // 基本設計書 10章：calc と domain は分岐で 90% 以上
      coverage: {
        provider: 'v8',
        include: ['src/calc/**/*.ts', 'src/domain/**/*.ts'],
        reporter: ['text-summary', 'text'],
        thresholds: { branches: 90 },
      },
    },
  }),
);
