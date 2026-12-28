// Mistakes alone, no style: what is wrong however it is written, and what a
// test need not meet. Two entries of one name in a table, say, of which
// JavaScript keeps the last and says nothing. make lint.
export default [
  { ignores: ['web/vendor/**', 'web/worlds/**', 'build/**', 'node_modules/**', 'shots/**'] },
  { files: ['**/*.js', '**/*.mjs'],
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-dupe-keys': 'error', 'no-dupe-class-members': 'error', 'no-dupe-args': 'error', 'no-dupe-else-if': 'error', 'no-duplicate-case': 'error',
      'no-const-assign': 'error', 'no-func-assign': 'error', 'no-import-assign': 'error', 'no-unreachable': 'error', 'no-self-assign': 'error',
      'no-unsafe-negation': 'error', 'no-unsafe-finally': 'error', 'use-isnan': 'error', 'valid-typeof': 'error', 'getter-return': 'error',
    } },
];
