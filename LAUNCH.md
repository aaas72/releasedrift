# Launch notes

Everything below comes from a real run. Review it again before using it in a launch post.

## Links

- GitHub repository: https://github.com/janheinvanasseldonk/releasedrift
- npm package: https://www.npmjs.com/package/releasedrift
- Demo recording: [demo.gif](demo.gif), rendered from `demo.tape` with VHS

## Local results

- Machine and OS: Apple M1 Pro, macOS 26.3, Node 25
- Inventory size: 104 Homebrew formulae and casks (no Go or Cargo installs on this machine)
- GitHub releases checked: 36 (56 tools mapped to a GitHub repository; 18 had no release for the expected tag, 2 had a release without assets)
- `DRIFTED`: 4, all reviewed with `--explain`. Assets changed after publish; may be benign. In each case the late assets have equal creation and update times, which fits a slow CI upload or a maintainer adding a build later. Nothing suggests compromise:
  - libvmaf 3.2.1 (Netflix/vmaf): one Linux zip uploaded about 13 minutes after publication by CI. Clears with `--grace 15m`.
  - lz4 1.10.0 (lz4/lz4): source tarball uploaded about 10 hours and Windows zips 12 days after publication.
  - lz4 1.11.1 (lz4/lz4): all four assets uploaded about 19 hours after publication.
  - tidy-html5 5.8.0 (htacg/tidy-html5): macOS packages uploaded almost 5 days after publication.
- `MISMATCH`: 0. Homebrew's pinned SHA-256 matched GitHub's digest for all 11 release assets where both were available.
- `UNPROTECTED`: 30
- `OK`: 2
- `UNKNOWN`: 68 (48 not mapped to a GitHub repository, 18 without a release for the expected tag, 2 releases without assets)
- False positives reviewed: the first run reported 11 `DRIFTED`. Seven of them only had an asset uploader different from the release author, nearly all `github-actions[bot]` uploading for a human author. A different uploader no longer produces `DRIFTED` on its own and a bot uploader no longer raises confidence, which brought the count to 4.
- Cold full scan duration: median 11.4 s over five runs (5.5 to 16.8 s)
- Warm full scan duration: median 5.7 s over five runs (5.5 to 15.4 s)
- Token mode and rate limit: authenticated with a `gh` token (5,000 requests per hour). A cold scan used about 55 requests, a warm scan about 18.

## Before launch

- [x] Review each reported drift before sharing it publicly.
- [x] Run `npm test` and `npm pack --dry-run` on the release commit.
- [x] Confirm every GitHub Action is pinned to a full commit SHA.
- [x] Add a GitHub remote and enable private vulnerability reporting.
- [ ] Authenticate to npm, publish the package, and verify `npx releasedrift --help` from the registry.
- [x] Record `demo.tape` with VHS and inspect the output.
- [x] Add only real findings and timings to this file.
