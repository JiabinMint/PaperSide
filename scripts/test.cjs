const { execFileSync: run } = require('node:child_process')
for (const suite of ['standard', 'BOUNDS_ONLY', 'WORKSPACE_ONLY', 'MODES_ONLY', 'RECENT_ONLY', 'DESK_ONLY']) {
  console.log('Testing', suite)
  run(process.execPath, ['tests/check.cjs'], { stdio: 'inherit', env: { ...process.env, [suite]: '1' } })
}
