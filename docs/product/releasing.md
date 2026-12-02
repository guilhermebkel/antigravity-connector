# Releasing

How a version of antigravity-connector is released. The image is public on GHCR: anyone can pull `ghcr.io/guilhermebkel/antigravity-connector` and run it, not only the owner's CapRover. So a release is a public product, and its version, notes and image tag must be right.

## What a release produces

- A commit `release: vX.Y.Z [skip ci]` on `main` with the new `version` in `package.json` and the version and date on the landing page (`site/`, `scripts/site-version.mjs`).
- The tag `vX.Y.Z` and a GitHub Release with generated notes.
- The image `ghcr.io/guilhermebkel/antigravity-connector` for `linux/amd64`, tagged `X.Y.Z` and `latest`.
- A publish of the landing page (`site/`) from the release tag, by the `pages` job of the same workflow. It also runs on a resume with `none`.

There is no npm package: `package.json` is `private`.

## Steps

1. Wait until CI is green on the latest commit of `main`.
2. Run the `Release` workflow (`.github/workflows/release.yml`) on `main`: Actions, Release, Run workflow.
3. Pick `patch`, `minor` or `major`. Pick `none` only to release the current version as is (the first release, or a resume).
4. Check that the GitHub Release exists, that the image tag `X.Y.Z` can be pulled without a login, and that the landing page shows `X.Y.Z`.

## What the workflow does

1. `ci-green` finds the latest commit that is not a release commit and waits for `ci.yml` to finish on it. A red, missing or unfinished CI stops the release before anything is published. The release never runs the checks again.
2. `release` bumps the version, sets the landing page version, commits, tags, pushes and creates the GitHub Release.
3. `image` builds the image from the tag and pushes it to GHCR.
4. `pages` publishes `site/` from the tag to GitHub Pages. It waits for `release`, so a red `ci-green` publishes nothing.

## If it fails

- Before the tag exists: fix the cause and run the workflow again with the same bump.
- After the tag exists (the `image` job failed): run the workflow again with `none`. It sees the tag and skips the commit, the tag and the push, then builds the image.
- A red `ci-green` is not a workflow problem: fix CI on the commit, or push a fix and wait for its CI.

## Rules

- A release never changes `main` by hand: only the workflow commits the version.
- A change to `site/` reaches the landing page only with the next release. A push to `main` does not publish it.
- The image is public, so it holds no secret. Secrets come from environment variables at run time (`API_KEY`), never from the build.
- The image has no login of the owner baked in: the `agy` login is made by the person who runs it (`docs/adr/0003-shell-out-to-agy-instead-of-using-the-token.md`).
- Change the steps here and in `README.md` (Development) together.
