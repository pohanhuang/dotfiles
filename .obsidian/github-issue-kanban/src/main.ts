import { Notice, Plugin, TFile, normalizePath } from "obsidian";
import { DEFAULT_SETTINGS, GITHUB_SECRET_ID, PluginSettings, readSettings } from "./types";
import { GitHubApi } from "./github-api";
import { SyncManager } from "./sync";
import { KanbanView, KANBAN_VIEW_TYPE } from "./kanban-view";
import { SettingsTab } from "./settings-tab";
import { LayoutMigrationModal, migrateVaultLayout } from "./vault-migration";
import { jiraSecretId, syncJira } from "./jira-sync";
import { attachProjectFilters } from "./project-filters";

export default class GithubIssueKanban extends Plugin {
  settings: PluginSettings = DEFAULT_SETTINGS;
  private syncManager!: SyncManager;
  private syncInterval: number | null = null;
  private jiraSyncing = false;

  async onload() {
    await this.loadSettings();
    this.syncManager = new SyncManager(this.app, this.settings);

    this.registerView(KANBAN_VIEW_TYPE, (leaf) =>
      new KanbanView(leaf, this.settings, this.syncManager)
    );

    this.addRibbonIcon("layout-dashboard", "Open Task Board", () => this.openBase(this.settings.basePath));

    this.addCommand({
      id: "open-kanban",
      name: "Open Task Board",
      callback: () => this.openBase(this.settings.basePath),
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
      id: "sync-jira-issues",
      name: "Sync Jira issues",
      callback: () => this.runJiraSync(),
    });

    this.addCommand({
      id: "open-pr-review-board",
      name: "Open PR Review Board",
      callback: () => this.openBase(this.settings.prReviewBasePath),
    });

    this.addCommand({
      id: "write-base-file",
      name: "Regenerate boards (discards Bases UI tweaks)",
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
    this.watchTaskBoards();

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
    const { settings, removedLegacyToken } = readSettings(await this.loadData());
    this.settings = settings;
    if (removedLegacyToken) await this.saveData(settings);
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
    const token = this.app.secretStorage?.getSecret(GITHUB_SECRET_ID);
    if (!token || !this.settings.githubUsername) {
      new Notice("Task Kanban: save your GitHub token and set your username in settings.");
      return;
    }
    const notice = new Notice("Syncing GitHub PRs…", 0);
    try {
      const api = new GitHubApi(token);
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
    const token = this.app.secretStorage?.getSecret(GITHUB_SECRET_ID);
    if (!token || !this.settings.githubUsername) {
      new Notice("Task Kanban: save your GitHub token and set your username in settings.");
      return;
    }
    if (this.settings.repositories.length === 0) {
      new Notice("Task Kanban: add at least one GitHub repository in settings.");
      return;
    }

    const notice = new Notice("Syncing GitHub issues…", 0);
    try {
      const api = new GitHubApi(token);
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

  private async runJiraSync() {
    if (this.jiraSyncing) return;
    this.jiraSyncing = true;
    const notice = new Notice("Syncing Jira issues…", 0);
    try {
      if (!this.app.secretStorage) throw new Error("Update to Obsidian 1.11.4 or later for Jira token storage.");
      const settings = { ...this.settings };
      const token = this.app.secretStorage.getSecret(jiraSecretId(settings.jiraBoardUrl));
      if (!token) throw new Error("Save a personal access token for this Jira server in plugin settings.");
      const count = await syncJira(this.app, settings, token);
      notice.setMessage(`Synced ${count} Jira issue${count === 1 ? "" : "s"}.`);
    } catch (e) {
      notice.setMessage(`Jira sync failed: ${(e as Error).message}`);
    } finally {
      this.jiraSyncing = false;
      setTimeout(() => notice.hide(), 6000);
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

  private watchTaskBoards() {
    const { workspace } = this.app;
    const attached = new Map<HTMLElement, () => void>();
    const refresh = () => {
      const path = normalizePath(this.settings.basePath);
      const roots = new Set(workspace.getLeavesOfType("bases")
        .filter((leaf) => leaf.getViewState().state?.file === path)
        .map((leaf) => leaf.view.containerEl));
      for (const [root, detach] of attached) {
        if (roots.has(root)) continue;
        detach();
        attached.delete(root);
      }
      for (const root of roots) {
        if (!attached.has(root)) attached.set(root, attachProjectFilters(root));
      }
    };
    this.registerEvent(workspace.on("file-open", refresh));
    this.registerEvent(workspace.on("layout-change", refresh));
    workspace.onLayoutReady(refresh);
    this.register(() => attached.forEach((detach) => detach()));
  }

  private async openBase(configuredPath: string) {
    const path = normalizePath(configuredPath);
    const { vault, workspace } = this.app;
    try {
      if (!vault.getAbstractFileByPath(path)) await this.syncManager.writeBaseFile();
      const file = vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) throw new Error(`Could not find ${path}`);
      const open = workspace.getLeavesOfType("bases").find((leaf) => leaf.getViewState().state?.file === path);
      if (open) await workspace.revealLeaf(open);
      else await workspace.getLeaf("tab").openFile(file);
    } catch (e) {
      new Notice(`Could not open board: ${(e as Error).message}`);
    }
  }

  private refreshKanban() {
    for (const leaf of this.app.workspace.getLeavesOfType(KANBAN_VIEW_TYPE)) {
      (leaf.view as KanbanView).render();
    }
  }
}
