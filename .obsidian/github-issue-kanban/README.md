# Task Kanban

A local, read-only source-note sync for GitHub issues and PRs and Jira Data Center issues.

## Commands

- **Sync GitHub issues** — syncs assigned issues, linked PR source notes, reviews, and review comments.
- **Sync Jira issues** — imports issues visible on the configured Jira board with its quick filter applied.
- **Open Task Board** — opens GitHub and Jira tasks in one Base, grouped by local status. Switch to **GitHub**, **Jira**, **Epics**, or **All Tasks** from the view menu.
- **Open PR Review Board** — opens the GitHub pull request Base, grouped by local review status.
- **Migrate vault to sources and notes layout** — one-time Obsidian-native migration:
  - `Tasks` → `Archive/Manual Tasks`
  - `Issues` → `Sources/GitHub/Issues`
  - `Knowledge` → `Notes/Knowledge`
  - `Harvester` → `Notes/Harvester`
  - `NV` → `Notes/NeuVector`

The migration updates links through Obsidian and leaves `Career`, `Diary`, `Bases`, and `Templates` unchanged.

## GitHub setup

In **Settings → Task Kanban**, enter your **GitHub personal access token** and click **Save token**. The field clears after saving and never displays the stored token. The token is stored in Obsidian Secret Storage (requires Obsidian 1.11.4+), not in `data.json`. Set your GitHub username and repositories, then run **Sync GitHub issues**.

On upgrade, Task Kanban removes the legacy plaintext GitHub token from its settings without migrating it. Revoke that token in GitHub and save a new one in Obsidian. Other settings are preserved; the plugin does not modify old backups.

## Jira setup

1. In **Settings → Task Kanban → Jira**, leave the prefilled SUSE Jira board URL (board `2168`, quick filter `9334`), or paste a Jira Data Center RapidBoard URL with a quick filter selected.
2. Create a personal access token in your Jira profile. Paste it into the plugin settings and click **Save token**. The token is stored in Obsidian Secret Storage (requires Obsidian 1.11.4+), not in `data.json`. Save a new token if you switch Jira servers.
3. Run **Sync Jira issues**, then **Open Task Board** from the command palette.

Jira sync runs only on demand. It updates metadata and a managed **Jira description** / **Jira discussion** section under `Sources/Jira/Issues`. The discussion includes all comments visible to your Jira token, with authors, times, and source links. Jira text is shown as plain text; attachments are not downloaded. Keep your own text outside the managed section. Your local status and card order are untouched, and notes that leave the filter keep their last imported discussion. Nothing is written back to Jira. Use a vault approved for storing internal Jira descriptions and comments.

## Existing Bases boards

**Last updated** on task cards and in **All Tasks** comes from the original GitHub or Jira issue, not the local file edit or sync time. It fills in on the next sync; it does not change the board order.

Use the Task Board's **Neuvector** or **Harvester** tag to filter by project, or **Clear** to show both again. The GitHub repo owner already supplies these tags; Jira `NVSHAS-*` issues also get `Neuvector`. Use the view menu to narrow by source, then the native **Filter** menu to narrow by issue, repository, or status. The Task Board shows only project tags on its cards and in its tag filter row; existing note tags are untouched. To hide the filter row on other Base Board views, install `../snippets/task-kanban-hide-tag-bar.css` in your vault's `.obsidian/snippets` folder and enable it under **Settings → Appearance → CSS snippets**. An active filter keeps the row visible until you clear it.

Task Kanban creates missing Bases without overwriting existing ones. **Regenerate boards** replaces both layouts with the defaults; back up any customized Bases first. An older, separate `Jira Issues.base` is left alone.

If a board shows **Unknown view type: kanban** after a Base Board update, use **Base Board: Migrate legacy views** from the command palette and select the affected boards. This keeps existing view settings. New Task Kanban boards use the current `base-board` view type by default.

## PR links

Synced issue notes include a collapsible **Related pull requests** callout. Its title opens the local PR source note; `GitHub ↗` opens GitHub. PR notes contain GitHub metadata, description, reviews, and review comments.

The plugin never writes back to GitHub and does not sync diffs, commits, or changed-file lists.

## Workflow

Use a personal GitHub repository for new personal work. The plugin syncs it as issue source notes; do not add new notes to `Archive/Manual Tasks`.
