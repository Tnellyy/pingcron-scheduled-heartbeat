# Verify a release candidate

## Offline

Install the single test dependency with `npm ci --ignore-scripts --no-audit --no-fund` in this directory. Run `npm test` with Node.js 20+ and Bash, using Git Bash on Windows. The tests parse the metadata and README workflow, then run the embedded shell with a local curl substitute. They require no monitor or network after installation. Verify that the pinned example and the release have identical runtime files with `git diff --exit-code 59025da0c1350930bf11e512e6a5e7bd19001732 HEAD -- action.yml`. Update the pin, tests and this check when changing the runtime.

## Isolated GitHub verification

Use a disposable repository, trusted runner, scratch monitor and private alert destination. Use safe, repeatable synthetic work. Never stop a customer job or store a live secret in a fixture. Record the candidate commit, event, attempt, scheduled time, job outcome, receipt time and separately observed notification time. Redact monitor URLs and credentials.

1. Install the README workflow with the same schedule and timezone on the monitor. Use a harmless command such as `test -f README.md` in a test repository with that file. Allow for GitHub queue delays. Check the default branch and Actions settings.
2. Wait for an actual scheduled run. Confirm its first attempt finished the workload and the monitor recorded a matching check-in. A passing CI job alone is insufficient.
3. Trigger a manual run and rerun the successful scheduled job. Both should skip the caller’s report and leave no additional receipt for those attempts. Distinguish any concurrent scheduled runs.
4. On this disposable workflow only, make the next scheduled workload exit nonzero. Verify the failure stays visible and no success arrives. Wait through grace and confirm actual alert receipt at the destination. Provider acceptance alone is insufficient.
5. Restore successful synthetic work and confirm recovery on the next automatic run. Remove temporary resources when authorized. Keep this test separate from the offline suite.

## Marketplace preparation

- Obtain owner approval for publication and licensing. Keep this repository dedicated to the Action with one root `action.yml`. Exclude dependencies, local logs, test records and the parent app. Review history and remove temporary workflows and test secrets before making it public.
- Verify metadata and name uniqueness, choose the Monitoring and Continuous integration categories and obtain owner acceptance of any required GitHub Marketplace agreement. Review [GitHub’s publishing requirements](https://docs.github.com/en/actions/how-tos/create-and-publish-actions/publish-in-github-marketplace).
- Retest against the exact candidate commit. Record the repository and full SHA in the usage example for remote installation. Keep the local copy option. Publish the approved tagged release through the Marketplace dialog and verify the listing and install link. Do not claim a listing or working delivery while evidence is missing.
