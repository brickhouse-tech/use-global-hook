export default {
  extends: ['@commitlint/config-conventional'],
  // Dependabot writes release-note URLs longer than 100 characters.
  ignores: [(message) => /^Signed-off-by: dependabot\[bot\]/m.test(message)],
  rules: {
    'type-enum': [2, 'always', ['feat','fix','docs','style','refactor','perf','test','build','ci','chore','revert','security']],
  },
};
