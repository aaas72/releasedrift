# Good first issue ideas

These are proposed issues, not claims that a mapping exists for every package. Each discoverer should return `UNKNOWN` when it cannot identify an exact GitHub repository or release.

1. **pipx inventory.** Read `pipx list --json` or pipx's local metadata, then map only packages with a clear GitHub origin. Add a fixture for an unmapped PyPI package.
2. **Scoop inventory.** Read installed manifests and capture version, source URL, and pinned hash. Compare a hash only when the URL is a GitHub `releases/download` asset.
3. **mise inventory.** Read the local installation list and lockfile, when present. Support a GitHub backend entry with an explicit repository and tag.
4. **asdf inventory.** Read installed versions and plugin origin metadata. Report `UNKNOWN` when the plugin's repository differs from the tool's release repository and no exact mapping is available.
5. **apt/dpkg inventory.** Start with locally installed packages whose origin metadata explicitly identifies a GitHub release. Leave ordinary distribution packages unmapped rather than guessing from the package name.

For each issue, add one discoverer file, register it in `src/cli.ts`, and include an offline fixture test. Nix is another useful follow-up once a reliable local origin mapping is identified.
