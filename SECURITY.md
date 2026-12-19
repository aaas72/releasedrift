# Security policy

Please report vulnerabilities through GitHub's private vulnerability reporting for this repository. If that option is unavailable, open a public issue asking for a private contact channel without including exploit details, credentials, or affected user data.

Include the affected version, a minimal reproduction, the impact, and any relevant release metadata. Avoid running untrusted binaries to produce a report. A JSON result from `releasedrift --explain TOOL --json` is useful, but remove local paths or other sensitive details before sharing it.

Security fixes will be released through a normal versioned release. This project does not publish silent asset replacements. The CLI has no telemetry, and checks never execute the installed target binary.
