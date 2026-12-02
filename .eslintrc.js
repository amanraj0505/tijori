module.exports = {
  root: true,
  extends: '@react-native',
  ignorePatterns: ['node_modules/', 'android/', 'ios/', 'coverage/'],
  rules: {
    'react-native/no-inline-styles': 'off',
    // Byte-level crypto/encoding code needs bitwise operators.
    'no-bitwise': 'off',
    'no-catch-shadow': 'off',
  },
  overrides: [
    {
      files: ['src/**/*.ts', 'src/**/*.tsx'],
      rules: {
        // Spec §0.4: never log anything from app code.
        'no-console': 'error',
        // Spec §0.2: no network APIs.
        'no-restricted-globals': [
          'error',
          { name: 'fetch', message: 'Tijori is offline: no network APIs.' },
          { name: 'XMLHttpRequest', message: 'Tijori is offline: no network APIs.' },
          { name: 'WebSocket', message: 'Tijori is offline: no network APIs.' },
          { name: 'EventSource', message: 'Tijori is offline: no network APIs.' },
        ],
        'no-restricted-properties': [
          'error',
          { object: 'globalThis', property: 'fetch', message: 'No network APIs.' },
          { object: 'window', property: 'fetch', message: 'No network APIs.' },
        ],
        'no-restricted-imports': [
          'error',
          {
            paths: [
              { name: '@react-native-async-storage/async-storage', message: 'No plaintext storage.' },
            ],
          },
        ],
      },
    },
    {
      // Components go through hooks/services — never core directly, never services directly.
      files: ['src/features/**/components/**', 'src/ui/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['@/core/**', '!@/core/model', '**/core/crypto/**', '**/core/db/**', '**/core/header/**', '**/core/formats/**'],
                message: 'Components must not import src/core (types in @/core/model are fine); use a hook.',
              },
              { group: ['@/services/*', '@/services/**', '**/services/**'], message: 'Components must not import src/services; use a hook.' },
            ],
          },
        ],
      },
    },
    {
      files: ['src/test/**', '**/__tests__/**', '**/*.test.ts', '**/*.test.tsx'],
      env: { jest: true, node: true },
      rules: { 'no-console': 'off' },
    },
  ],
};
