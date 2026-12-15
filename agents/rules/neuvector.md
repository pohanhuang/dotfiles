# NeuVector Agent Rules
# Loaded by scoped-rules.ts when the cwd has a path segment named "neuvector".

- Bumping Helm chart versions or image tags: use the `neuvector-helm-bump` skill.
- Publishing Rancher feature charts or opening `rancher/charts` PRs: use the
  `neuvector-rancher-feature-chart-release` skill.
- Show the exact PR text and get explicit approval before opening or updating a PR,
  dispatching a workflow, or pushing a branch.

## Workspace layout

`~/suse/neuvector/` is the workspace root, not the `neuvector/` source checkout. The component repositories are siblings:

```text
~/suse/neuvector/
├── manager/
├── neuvector/                         # Core source: Controller, Enforcer, shared parser
├── neuvector-helm/
├── neuvector-tests/
├── neuvector-vulnerability-scanner-plugin/
├── rancher-charts/
├── rancher-charts-release-tracking/
├── registry-adapter/
├── release/                           # Build and release workflows; publishes the DB
├── scanner/                           # Matches packages against the DB
├── sigstore-interface/
├── updater/
├── vul-dbgen/                         # Generates the vulnerability DB
└── vuldb/
```

Paths below are relative to this workspace root.

## Components and scan flow

- The Controller (`neuvector/controller/`) is the cluster's central control point. It coordinates scans and receives results. For a running container, it calls Scanner's `ScanRunning` RPC (`neuvector/controller/rpc/scanner.go:284`).
- **Running-container scans:** Scanner calls `ScanGetFiles` on the Enforcer (`neuvector/agent/`). The Enforcer collects files from the container, extracts package data, and returns it to Scanner for vulnerability matching. Registry and container image scans use Scanner's `ScanImage` path; do not assume they go through the Enforcer (`neuvector/agent/grpc.go:52`, `scanner/cmd/scanner/server.go:63`, `scanner/cmd/scanner/server.go:138`).
- **Vulnerability database:** `vul-dbgen/` generates the DB, workflows in `release/` publish the `cvedb` artifact, and Scanner uses its `cvedb.regular` file to match vulnerabilities. When investigating a specific release, record the Scanner version and the DB version it actually loaded. Do not substitute the VDB website or the latest DB (`release/README.md:19`, `release/README.md:160`).

## Investigating missed detections

1. Identify the scan path (running container or image) and reproduce with the actual artifact. Check whether the parser emits a package record. Record the emitted `ModuleName` and `Version` rather than assuming they match the Maven coordinates.
2. Check `apps.tb` in the exact DB used for the scan. Scanner looks up rules by `ModuleName` first, then evaluates the version. A CVE listed on the VDB website does not prove `apps.tb` has a matching package name and affected version range (`scanner/common/db.go:661`, `scanner/cvetools/apps.go:45`, `scanner/cvetools/apps.go:99`).
3. Report package identification, DB rule verification, and end-to-end scan results separately. If no package record is emitted, even a correct DB rule cannot match. That does not prove the rule is missing.

## Case study: Apache Axis (`axis:axis:1.4`)

- **Confirmed: package identification misses Axis.** The Maven Central JAR has no `pom.properties`. Its `Implementation-Title` and `Implementation-Version` appear in the `Name: org/apache/axis` section after the first blank line. In v5.4.9, v5.6.3, v5.7.0, and `main` as checked during the investigation, the parser stops at that blank line and emits no package record if the title or version is missing (`neuvector/share/scan/apps.go:359`, `neuvector/share/scan/apps.go:455`).
- **Reading that section alone would not produce Maven coordinates.** The JAR uses `Implementation-Vendor`, not the `Implementation-Vendor-Id` field the parser reads. If the parser read past the blank line but otherwise behaved the same, it would emit `jar:Apache Axis` rather than `axis:axis`, and `1.4 1855 April 22 2006` rather than `1.4` (`neuvector/share/scan/apps.go:48`, `neuvector/share/scan/apps.go:435`).
- **Unverified: whether the DB rule is also missing.** The original investigation did not verify the DB version named in Jira or rerun a full container scan. The evidence confirms the package identification failure, not whether `apps.tb` contains a matching rule.
