# PingCron Scheduled Heartbeat

Send an empty HTTPS POST to [PingCron](https://www.pingcron.io/github-actions-scheduled-workflow-monitoring?utm_source=github&utm_medium=referral&utm_campaign=scheduled_heartbeat) when a scheduled GitHub Actions job finishes its required work. A manual run or rerun cannot stand in for the original scheduled attempt. If the job never starts, an independent PingCron monitor can alert when its expected check-in is missing.

## Monitor one job

1. Choose one trusted Linux job, one schedule and one monitor. Match the scheduler timezone and allow grace for queueing, work, validation and delivery. The example runs at 02:17 UTC. Use an isolated monitor for testing.
2. Add the monitor’s private success URL as the Actions secret `PINGCRON_URL`. Copy the full `https://api.pingcron.io/ping/<slug>` URL. The same path on `pingcron.io` and `www.pingcron.io` is supported. Keep the URL secret. Never include it in source or logs.
3. Copy [action.yml](action.yml) to `.github/actions/pingcron/action.yml` in the repository that runs the job. This is the only runtime file. Use a trusted checkout with Bash and curl. No PingCron repository permissions are needed.
4. Replace `./sync-and-verify.sh` with your workload and output checks. Make them exit nonzero on failure. Keep the reporting step last in the same job. Save the workflow on the default branch.

```yaml
name: Daily sync
on:
  schedule:
    - cron: '17 2 * * *'
  workflow_dispatch:
permissions:
  contents: read
jobs:
  sync:
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd # v6.0.2
        with:
          persist-credentials: false
      - name: Run and validate the sync
        id: workload
        run: ./sync-and-verify.sh
      - name: Report scheduled success
        id: heartbeat
        if: success() && steps.workload.outcome == 'success' && github.event_name == 'schedule' && github.run_attempt == '1'
        uses: ./.github/actions/pingcron
        with:
          success-url: ${{ secrets.PINGCRON_URL }}
```

The caller checks the workload outcome before passing a secret. Keep failures visible and avoid ignored errors, matrix jobs or multiple workflows reporting to one monitor. The Action sees the job status at that step. Later cleanup or a parallel job may still fail. A check-in alone cannot verify the business result.

## Read the result

The required input `success-url` accepts the success endpoint only. The Action sends no commands, repository metadata, logs or attribution. The link above tags documentation referrals. Protect secrets from untrusted code and keep shell tracing disabled.

| `steps.heartbeat.outputs.result` | What happened |
| --- | --- |
| `accepted` | The endpoint returned HTTP 2xx. Confirm the timestamp in the monitor’s receipt history. |
| `skipped` | The Action ran but the event, attempt or job status was ineligible. If GitHub skipped the entire step, there is no output. |
| `invalid` | The URL was missing or invalid. The step fails before any request. |
| `unconfirmed` | Reporting failed or no 2xx response arrived. The step fails. Check receipts before repeating work. |

Only the POST can retry, up to twice for transient failures. Each attempt uses a five-second connection timeout and a ten-second request timeout. The retry budget is 20 seconds and an in-progress attempt may outlast it. A lost response can lead to duplicate receipts. Redirects are rejected. A missing signal can reflect the scheduler, the workload or delivery.

See [verification and release checks](RELEASE.md) before publishing. [GitHub scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) and [attempt and job status contexts](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts) explain the guards.
