# GitHub Issue Kanban

A local, read-only GitHub issue and PR source-note sync for Obsidian.

## Commands

- **Sync GitHub issues** — syncs assigned issues, linked PR source notes, reviews, and review comments.
- **Migrate vault to sources and notes layout** — one-time Obsidian-native migration:
  - `Tasks` → `Archive/Manual Tasks`
  - `Issues` → `Sources/GitHub/Issues`
  - `Knowledge` → `Notes/Knowledge`
  - `Harvester` → `Notes/Harvester`
  - `NV` → `Notes/NeuVector`

The migration updates links through Obsidian and leaves `Career`, `Diary`, `Bases`, and `Templates` unchanged.

## PR links

Synced issue notes include a collapsible **Related pull requests** callout. Its title opens the local PR source note; `GitHub ↗` opens GitHub. PR notes contain GitHub metadata, description, reviews, and review comments.

The plugin never writes back to GitHub and does not sync diffs, commits, or changed-file lists.

## Workflow

Use a personal GitHub repository for new personal work. The plugin syncs it as issue source notes; do not add new notes to `Archive/Manual Tasks`.
