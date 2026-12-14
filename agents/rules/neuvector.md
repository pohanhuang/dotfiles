# NeuVector Agent Rules
# Loaded by scoped-rules.ts when the cwd has a path segment named "neuvector".

- Bumping Helm chart versions or image tags: use the `neuvector-helm-bump` skill.
- Publishing Rancher feature charts or opening `rancher/charts` PRs: use the
  `neuvector-rancher-feature-chart-release` skill.
- Show the exact PR text and get explicit approval before opening or updating a PR,
  dispatching a workflow, or pushing a branch.
