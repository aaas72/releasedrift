# Contributing

The most useful contribution is another install discoverer. Apt, Scoop, mise, asdf, Nix, and pipx are good starting points.

1. Add one file in `src/discoverers/` exporting a `Discoverer` with `name` and `discover()`.
2. Return `InstalledTool` entries with a name, installed version, GitHub owner and repository when known, and evidence explaining how the mapping was found. Leave `source` undefined when it cannot be established locally, so the result becomes `UNKNOWN`.
3. Keep discovery read only. Never run an installed target binary. If a package manager command is necessary, invoke it with fixed arguments and a timeout.
4. Register the discoverer in `src/cli.ts` and add a fixture-based test. Tests must not call the network.

Run `npm test` and `npm pack --dry-run` before submitting a change. The project targets Node 20 or newer and has no runtime dependencies.
