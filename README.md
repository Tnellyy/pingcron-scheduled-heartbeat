# PingCron Scheduled Heartbeat

Find out when a scheduled GitHub Actions job misses a check-in, even if the workflow never starts. This Action sends an empty HTTPS POST to [PingCron](https://www.pingcron.io/github-actions-scheduled-workflow-monitoring?utm_source=github&utm_medium=referral&utm_campaign=scheduled_heartbeat) after the required work and validation pass on the first scheduled attempt. Manual runs and reruns leave the monitor unchanged.

For example, a daily backup should check in **after** you verify the archive. If GitHub never starts the job or the verification fails, PingCron can alert once the expected time and grace period pass. The next scheduled success can close the incident.

## Monitor one job

1. [Set up an isolated monitor](https://www.pingcron.io/github-actions-scheduled-workflow-monitoring?utm_source=github&utm_medium=referral&utm_campaign=scheduled_heartbeat). Use the same schedule and timezone as the workflow. The example runs daily at 02:17 UTC. Configure an alert destination and allow grace for queueing, work, validation and delivery.
2. Add the monitor’s private success URL as the Actions secret `PINGCRON_URL`. Copy the full `https://api.pingcron.io/ping/<slug>` URL. The same path on `pingcron.io` and `www.pingcron.io` is supported. Keep the URL secret. Never include it in source or logs.
3. Use the pinned Action below on a trusted Linux runner with Bash and curl. The example needs read access to check out your script. PingCron needs no access to your repository.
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
        uses: Tnellyy/pingcron-scheduled-heartbeat@5091d457563161b61a87496b2978e172ea9a29f1
        with:
          success-url: ${{ secrets.PINGCRON_URL }}
```

**Local copy.** You can also copy [action.yml](action.yml) to `.github/actions/pingcron/action.yml` in your repository and replace the heartbeat step’s `uses` value with `./.github/actions/pingcron`. Keep the checkout step. This is the only runtime file.

## Test the alert before relying on it

1. Let the scheduler run your test job and confirm a matching success in PingCron. Clicking **Run workflow** should leave the receipt count unchanged.
2. In that isolated job, deliberately fail the workload for one scheduled run. Confirm the job stays red, the heartbeat step is skipped and the missed-run notification reaches your destination after grace.
3. Restore the workload. Wait for an automatic success, check the receipt and confirm the recovery notification. Stop the test schedule and pause the scratch monitor together.

GitHub can delay scheduled jobs. If a notification arrives before the first run starts, check the scheduler and compare the actual start and finish times with the monitor deadline. Give the job enough grace for normal variation. A missing receipt alone cannot identify the cause.

Keep failures visible and avoid ignored errors, matrix jobs or multiple workflows reporting to one monitor. The Action sees the job status at that step. Later cleanup or a parallel job may still fail. A check-in alone cannot verify the business result.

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

## License

The GitHub Action is available under the [MIT License](LICENSE).
