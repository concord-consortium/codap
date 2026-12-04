# Deployment

S3 deployment is handled by GitHub Actions. Pushes are deployed to `models-resources/codap3/` by the `s3-deploy` job in [`v3.yml`](../.github/workflows/v3.yml).

Each build also writes `oss-libraries.json`, `THIRD-PARTY-NOTICES.md` and `LICENSE.txt` (a copy of CODAP's own `LICENSE`) next to `index.html` (see `webpack-license-plugin` in [`webpack.config.js`](../webpack.config.js)). The About dialog loads `oss-libraries.json` and links to `THIRD-PARTY-NOTICES.md` and `LICENSE.txt`, building the URLs with `getBuildAssetUrl()`, so pages promoted to the top level still use the files in their version folder.

`partner-settings.json`, also written next to `index.html`, lists the partner settings and partner config versions that build accepts. It stays in the version folder when a release promotes `index-top.html`, so the partner config authoring page can read it at `/app/version/<tag>/partner-settings.json`; see [`docs/partner-settings.md`](../docs/partner-settings.md).

A released version is promoted to the top-level `index.html` by [`release-v3-production.yml`](../.github/workflows/release-v3-production.yml) via `workflow_dispatch`. [`release-v3-beta.yml`](../.github/workflows/release-v3-beta.yml) and [`release-v3-ai4vs.yml`](../.github/workflows/release-v3-ai4vs.yml) promote a version the same way, to `beta` and `ai4vs`. [`release-v3-staging.yml`](../.github/workflows/release-v3-staging.yml) copies to two destinations, `index-staging.html` and `staging`, in two separate steps.

The production and staging workflows also promote the version's two partner pages to their release copies, served `no-cache` like `index.html`: the mock partner LMS page, `partner-lms-demo-top.html`, to `partner-lms-demo/index.html` and `partner-lms-demo-staging/index.html`, and the partner config authoring page, `partner-config-top.html`, to `partner-config/index.html` and `partner-config-staging/index.html`. The beta and ai4vs workflows promote neither page.

They promote them with [`release-top-page.sh`](../.github/scripts/release-top-page.sh), whose header explains the headers it sets and what it does when the tag has no page (any version built before the page). The workflows run the script from the branch they are dispatched from, not from the tag, so a tag older than the script can still be released.

See the Deployment section of the [README](../README.md) for the full release process.

## AWS Access

The GitHub actions in this project are allowed to update files in S3 using OIDC. An IAM role has been created in AWS with a trust policy that allows GitHub actions in this specific repository to assume this IAM role. The IAM role has a `RepoName` tag and a managed policy that uses this tag to give the role's users permission to update files in `models-resources/[RepoName]`.

This repository is named `codap` but deploys to `models-resources/codap3/`, so the shared managed policy alone does not grant the access the deploys need. The role therefore carries an additional inline policy, `codap3-deploy`, that grants the same S3 permissions on `models-resources/codap3/*`.

The role is set up to serve the CODAP v2 deploys on the `master` branch as well: its trust policy allows any branch of this repository, and it carries a second inline policy, `codap-dev-deploy`, covering the `models-resources/codap-dev/` prefix that v2 uses.

See [deploy-setup.md in starter-projects](https://github.com/concord-consortium/starter-projects/blob/main/doc/deploy-setup.md) for how the AWS side is set up.
