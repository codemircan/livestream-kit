import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['**/dist/', '**/build/', '**/coverage/', '**/.turbo/', '**/.vite/']),
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx,mts,cts}'],
    extends: [js.configs.recommended],
  },
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    extends: [tseslint.configs.recommended],
    // The TypeScript preset assumes the compiler reports unreachable code.
    rules: { 'no-unreachable': 'error' },
  },
  {
    files: ['apps/{api,dashboard}/{src,test}/**/*.{ts,tsx}', 'packages/shared/src/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    rules: {
      'no-self-compare': 'error',
      'no-promise-executor-return': 'error',
      // Catch bare rejections without trying to infer the return types of calls.
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ExpressionStatement > CallExpression[callee.object.name='Promise'][callee.property.name='reject'][callee.computed=false]",
          message: 'Handle, await, or return the rejected promise.',
        },
      ],
    },
  },
);
