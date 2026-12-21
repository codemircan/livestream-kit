import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,packages}/*/**/*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    exclude: [...configDefaults.exclude, '**/dist/**', '**/build/**'],
  },
});
