import { Notice, Plugin, normalizePath } from "obsidian";
import { DEFAULT_SETTINGS, PluginSettings } from "./types";
import { GitHubApi } from "./github-api";
import { SyncManager } from "./sync";
import { KanbanView, KANBAN_VIEW_TYPE } from "./kanban-view";
import { SettingsTab } from "./settings-tab";
import { LayoutMigrationModal, migrateVaultLayout } from "./vault-migration";

export default class GithubIssueKanban extends Plugin {
  settings: PluginSettings = DEFAULT_SETTINGS;
  private syncManager!: SyncManager;
  private syncInterval: number | null = null;

  async onload() {
    await this.loadSettings();
    this.syncManager = new SyncManager(this.app, this.settings);

    this.registerView(KANBAN_VIEW_TYPE, (leaf) =>
      new KanbanView(leaf, this.settings, this.syncManager)
    );

    this.addRibbonIcon("layout-dashboard", "Open Issue Kanban", () => this.openKanban());

    this.addCommand({
      id: "open-kanban",
      name: "Open Kanban board",
      callback: () => this.openKanban(),
    });

    this.addCommand({
      id: "sync-issues",
      name: "Sync GitHub issues",
      callback: () => this.runSync(),
    });

    this.addCommand({
      id: "sync-prs",
      name: "Sync GitHub PRs",
      callback: () => this.runPRSync(),
    });

    this.addCommand({
      id: "write-base-file",
      name: "Regenerate .base file (discards Bases UI tweaks)",
      callback: () => this.writeBase(),
    });

    this.addCommand({
      id: "migrate-vault-layout",
      name: "Migrate vault to sources and notes layout",
      callback: () => this.openMigration(),
    });

    this.addCommand({
      id: "adopt-existing",
      name: "Adopt existing notes that link a GitHub issue",
      callback: async () => {
        const n = await this.syncManager.adoptExistingNotes();
        new Notice(`Adopted ${n} notes.`);
      },
    });

    this.addSettingTab(new SettingsTab(this.app, this));
    this.watchSubIssues();

    if (this.settings.syncOnStartup) {
      this.app.workspace.onLayoutReady(() => this.runSync());
    }

    this.startAutoSync();
  }

  onunload() {
    if (this.syncInterval !== null) window.clearInterval(this.syncInterval);
    this.app.workspace.detachLeavesOfType(KANBAN_VIEW_TYPE);
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.syncManager = new SyncManager(this.app, this.settings);
    this.startAutoSync();
    this.refreshKanban();
  }

  private notify(title: string, body: string) {
    if (Notification.permission === "granted") {
      new Notification(title, { body, silent: true });
    } else if (Notification.permission !== "denied") {
      Notification.requestPermission().then((p) => {
        if (p === "granted") new Notification(title, { body, silent: true });
      });
    }
  }

  private async runPRSync() {
    if (!this.settings.githubToken || !this.settings.githubUsername) {
      new Notice("GitHub Issue Kanban: set token and username in settings.");
      return;
    }
    const notice = new Notice("Syncing GitHub PRs…", 0);
    try {
      const api = new GitHubApi(this.settings.githubToken);
      const { written, failed } = await this.syncManager.syncPRsOnly(api, (msg) => {
        notice.setMessage(msg);
      });
      const msg = `Synced ${written} PRs` + (failed > 0 ? `, ${failed} failures` : "") + ".";
      notice.setMessage(msg);
      setTimeout(() => notice.hide(), 3000);
      this.notify("GitHub PR Sync", msg);
      this.refreshKanban();
    } catch (e) {
      notice.setMessage(`PR sync failed: ${(e as Error).message}`);
      setTimeout(() => notice.hide(), 5000);
    }
  }

  private async runSync() {
    if (!this.settings.githubToken || !this.settings.githubUsername) {
      new Notice("GitHub Issue Kanban: set token and username in settings.");
      return;
    }
    if (this.settings.repositories.length === 0) {
      new Notice("GitHub Issue Kanban: add at least one repository in settings.");
      return;
    }

    const notice = new Notice("Syncing GitHub issues…", 0);
    try {
      const api = new GitHubApi(this.settings.githubToken);
      const { written, skipped, prsWritten, prsFailed } = await this.syncManager.sync(api, (msg) => {
        notice.setMessage(msg);
      });
      await this.syncManager.writeBaseFile();
      notice.setMessage(
        `Synced ${written} issues, ${prsWritten} PRs` +
          (skipped > 0 ? `, skipped ${skipped} closed` : "") +
          (prsFailed > 0 ? `, ${prsFailed} PR failures` : "") +
          "."
      );
      const syncMsg =
        `Synced ${written} issues, ${prsWritten} PRs` +
        (skipped > 0 ? `, skipped ${skipped} closed` : "") +
        (prsFailed > 0 ? `, ${prsFailed} PR failures` : "") +
        ".";
      notice.setMessage(syncMsg);
      setTimeout(() => notice.hide(), 3000);
      this.notify("GitHub Issue Sync", syncMsg);
      this.refreshKanban();
    } catch (e) {
      notice.setMessage(`Sync failed: ${(e as Error).message}`);
      setTimeout(() => notice.hide(), 5000);
    }
  }

  /** Kanbase writes frontmatter directly, so epic progress has to react to the
   * vault rather than only to drags handled by this plugin. */
  private watchSubIssues() {
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        if (this.syncManager.syncing) return;
        if (!file.path.startsWith(normalizePath(this.settings.issueFolder) + "/")) return;
        const parent = this.app.metadataCache.getFileCache(file)?.frontmatter?.["parent_issue"];
        if (typeof parent === "string") void this.syncManager.recountEpic(parent);
      })
    );
  }

  private async writeBase() {
    const path = await this.syncManager.writeBaseFile(true);
    new Notice(`Overwrote ${path}`);
  }

  private openMigration() {
    new LayoutMigrationModal(this.app, async () => {
      const result = await migrateVaultLayout(this.app, this.settings);
      this.settings = result.settings;
      await this.saveSettings();
      new Notice(
        `Moved ${result.moved.length} folders` +
          (result.skipped.length ? `; skipped ${result.skipped.join(", ")}.` : ".")
      );
    }).open();
  }

  private startAutoSync() {
    if (this.syncInterval !== null) window.clearInterval(this.syncInterval);
    const mins = this.settings.syncIntervalMinutes;
    if (mins > 0) {
      this.syncInterval = window.setInterval(() => this.runSync(), mins * 60 * 1000);
    }
  }

  private async openKanban() {
    const existing = this.app.workspace.getLeavesOfType(KANBAN_VIEW_TYPE);
    if (existing.length > 0) {
      this.app.workspace.revealLeaf(existing[0]);
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: KANBAN_VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }

  private refreshKanban() {
    for (const leaf of this.app.workspace.getLeavesOfType(KANBAN_VIEW_TYPE)) {
      (leaf.view as KanbanView).render();
    }
  }
}
