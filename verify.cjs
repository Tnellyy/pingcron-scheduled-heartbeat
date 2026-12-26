// Offline contracts for the actual metadata, documented workflow and embedded script.
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { mkdtempSync, readFileSync, rmdirSync, unlinkSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { parse } = require('yaml')

const read = name => readFileSync(join(__dirname, name), 'utf8').replaceAll('\r\n', '\n')
const action = parse(read('action.yml'))
const workflow = parse(read('README.md').split('```yaml\n')[1].split('```')[0])
const [report] = action.runs.steps
const [checkout, work, call] = workflow.jobs.sync.steps
assert.equal(action.runs.using, 'composite')
assert.equal(action.runs.steps.length, 1)
assert.equal(action.inputs['success-url'].required, true)
assert.equal(action.outputs.result.value, '${{ steps.report.outputs.result }}')
assert.equal(report.id, 'report')
assert.equal(report.shell, 'bash')
assert.deepEqual(report.env, {
  EVENT_NAME: '${{ github.event_name }}',
  ATTEMPT: '${{ github.run_attempt }}',
  JOB_STATUS: '${{ job.status }}',
  PINGCRON_URL: '${{ inputs.success-url }}',
})
assert(!report.run.includes('${{'))
assert.equal(workflow.jobs.sync.steps.length, 3)
assert.deepEqual(workflow.on, { schedule: [{ cron: '17 2 * * *' }], workflow_dispatch: null })
assert.deepEqual(workflow.permissions, { contents: 'read' })
assert.equal(checkout.with['persist-credentials'], false)
assert.equal(work.id, 'workload')
assert.equal(call.id, 'heartbeat')
assert.equal(call.uses, 'Tnellyy/pingcron-scheduled-heartbeat@5091d457563161b61a87496b2978e172ea9a29f1')
assert(read('README.md').includes('`./.github/actions/pingcron`'))
assert.equal(call.with['success-url'], '${{ secrets.PINGCRON_URL }}')
assert.equal(call.if, "success() && steps.workload.outcome == 'success' && github.event_name == 'schedule' && github.run_attempt == '1'")
for (const step of [work, call, report]) assert.equal(step['continue-on-error'], undefined)

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash'
const slug = 'synthetic_canary-37'
const url = 'https://api.pingcron.io/ping/' + slug
// No executables on PATH. Check every curl argument and read the URL via stdin.
// FD 3 records invocations even when the script suppresses curl diagnostics.
const stub = [
  'exec 3>&2',
  'curl() {',
  '  echo invoked >&3',
  '  [[ "$*" = "--disable --silent --fail --globoff --proto =https --request POST --connect-timeout 5 --max-time 10 --retry 2 --retry-max-time 20 --output /dev/null --write-out %{http_code} --config -" ]] || return 41',
  '  read -r line || return 42',
  '  [[ "$line" = "url = \\"$PINGCRON_URL\\"" ]] || return 43',
  '  echo "$PINGCRON_URL" >&2',
  '  printf "%s" "$HTTP"',
  '  return "$RC"',
  '}',
  'PATH=/offline/no-executables',
].join('\n')

function check(name, expected, overrides = {}) {
  const env = {
    SystemRoot: process.env.SystemRoot || '',
    GITHUB_OUTPUT: 'result.txt',
    EVENT_NAME: 'schedule', ATTEMPT: '1', JOB_STATUS: 'success',
    PINGCRON_URL: url, HTTP: '200', RC: '0', ...overrides,
  }
  const cwd = mkdtempSync(join(tmpdir(), 'pingcron-action-'))
  const output = join(cwd, env.GITHUB_OUTPUT)
  try {
    const result = spawnSync(bash, ['--noprofile', '--norc', '-c', stub + '\n' + report.run],
      { cwd, env, encoding: 'utf8', timeout: 5000 })
    if (result.error) throw result.error
    const failed = ['invalid', 'unconfirmed'].includes(expected)
    assert.equal((result.stdout + result.stderr).includes(slug), false, name + ' leaked a private value')
    assert.equal(result.status, failed ? 1 : 0, name + ' exit code: ' + result.stderr)
    assert.equal(result.stderr.trim(), ['accepted', 'unconfirmed'].includes(expected) ? 'invoked' : '', name + ' request count')
    assert.equal(readFileSync(output, 'utf8').trim(), 'result=' + expected, name + ' output')
    assert.equal(result.stdout.includes('::error::'), failed, name + ' error')
    console.log('PASS', name)
  } finally {
    try { unlinkSync(output) } catch (err) { if (err.code !== 'ENOENT') throw err }
    rmdirSync(cwd)
  }
}

check('scheduled success', 'accepted')
check('www origin', 'accepted', { PINGCRON_URL: url.replace('api.', 'www.') })
check('apex origin', 'accepted', { PINGCRON_URL: url.replace('api.', '') })
check('manual dispatch', 'skipped', { EVENT_NAME: 'workflow_dispatch' })
check('PR with missing secret', 'skipped', { EVENT_NAME: 'pull_request', PINGCRON_URL: '' })
check('scheduled rerun', 'skipped', { ATTEMPT: '2' })
check('unknown attempt', 'skipped', { ATTEMPT: '' })
check('failed work', 'skipped', { JOB_STATUS: 'failure' })
check('cancelled job', 'skipped', { JOB_STATUS: 'cancelled' })
for (const [name, value] of [
  ['missing URL', ''],
  ['insecure URL', url.replace('https:', 'http:')],
  ['other host', url.replace('api.pingcron.io', 'example.invalid')],
  ['credentials', url.replace('api.', 'user@api.')],
  ['failure path', url + '/fail'],
  ['start path', url + '/start'],
  ['reserved slug', url.replace(slug, 'fail')],
  ['query', url + '?source=job'],
  ['injected option', url + '"\nurl = "https://example.invalid/'],
  ['shell text', url + '$(echo unexpected)'],
]) check(name, 'invalid', { PINGCRON_URL: value })
check('no content', 'accepted', { HTTP: '204' })
check('redirect', 'unconfirmed', { HTTP: '302' })
check('server error', 'unconfirmed', { HTTP: '500', RC: '22' })
check('timeout', 'unconfirmed', { HTTP: '000', RC: '28' })
check('connection lost after headers', 'unconfirmed', { RC: '28' })
