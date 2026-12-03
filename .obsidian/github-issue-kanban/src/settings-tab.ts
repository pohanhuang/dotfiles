import { App, PluginSettingTab, Setting } from "obsidian";
import type GithubIssueKanban from "./main";

export class SettingsTab extends PluginSettingTab {
  constructor(app: App, private plugin: GithubIssueKanban) {
    super(app, plugin);
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("GitHub token")
      .setDesc("Personal access token with repo read scope.")
      .addText((t) =>
        t
          .setPlaceholder("ghp_...")
          .setValue(this.plugin.settings.githubToken)
          .onChange(async (v) => {
            this.plugin.settings.githubToken = v.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("GitHub username")
      .setDesc("Your GitHub login (for assignee filter).")
      .addText((t) =>
        t
          .setValue(this.plugin.settings.githubUsername)
          .onChange(async (v) => {
            this.plugin.settings.githubUsername = v.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Repositories")
      .setDesc("One repo per line in owner/repo format.")
      .addTextArea((t) =>
        t
          .setValue(this.plugin.settings.repositories.join("\n"))
          .onChange(async (v) => {
            this.plugin.settings.repositories = v
              .split("\n")
              .map((r) => r.trim())
              .filter(Boolean);
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Issue folder")
      .setDesc("Vault folder for plugin-managed GitHub issue source notes.")
      .addText((t) =>
        t
          .setValue(this.plugin.settings.issueFolder)
          .onChange(async (v) => {
            this.plugin.settings.issueFolder = v.trim() || "Sources/GitHub/Issues";
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("PR folder")
      .setDesc("Vault folder for plugin-managed GitHub pull request source notes.")
      .addText((t) =>
        t
          .setValue(this.plugin.settings.prFolder)
          .onChange(async (v) => {
            this.plugin.settings.prFolder = v.trim() || "Sources/GitHub/Pull Requests";
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Ignored PR repos")
      .setDesc("Repos to skip when syncing review-requested PRs. One per line, e.g. owner/repo.")
      .addTextArea((t) =>
        t
          .setValue(this.plugin.settings.ignoredPRRepos.join("\n"))
          .onChange(async (v) => {
            this.plugin.settings.ignoredPRRepos = v.split("\n").map((s) => s.trim()).filter(Boolean);
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl).setName("Board").setHeading();

    new Setting(containerEl)
      .setName("Status property")
      .setDesc("Frontmatter property used for board columns. Never overwritten by sync.")
      .addText((t) =>
        t.setValue(this.plugin.settings.statusProperty).onChange(async (v) => {
          this.plugin.settings.statusProperty = v.trim() || "status";
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Category value")
      .setDesc("Value written to the category property, matching your existing tickets.")
      .addText((t) =>
        t.setValue(this.plugin.settings.categoryValue).onChange(async (v) => {
          this.plugin.settings.categoryValue = v.trim() || "Task";
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Columns")
      .setDesc("Comma-separated column names, written into the .base file.")
      .addText((t) =>
        t
          .setValue(this.plugin.settings.columns.join(", "))
          .onChange(async (v) => {
            this.plugin.settings.columns = v
              .split(",")
              .map((c) => c.trim())
              .filter(Boolean);
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Default status")
      .setDesc("Status given to newly synced issues and new manual tickets.")
      .addText((t) =>
        t.setValue(this.plugin.settings.defaultStatus).onChange(async (v) => {
          this.plugin.settings.defaultStatus = v.trim() || "Backlog";
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Done status")
      .setDesc("Column that counts as finished for epic progress.")
      .addText((t) =>
        t.setValue(this.plugin.settings.doneStatus).onChange(async (v) => {
          this.plugin.settings.doneStatus = v.trim() || "Done";
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Base file path")
      .setDesc("Generated .base file, rewritten on every sync.")
      .addText((t) =>
        t.setValue(this.plugin.settings.basePath).onChange(async (v) => {
          this.plugin.settings.basePath = v.trim() || "Bases/GitHub Issues.base";
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Board view type")
      .setDesc("kanban for Base Board, kanbase for Kanbase.")
      .addText((t) =>
        t.setValue(this.plugin.settings.boardViewType).onChange(async (v) => {
          this.plugin.settings.boardViewType = v.trim() || "kanban";
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl).setName("Sync").setHeading();

    new Setting(containerEl)
      .setName("Skip closed issues")
      .setDesc("Once an issue is recorded as closed, stop rewriting its note.")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.skipClosedIssues).onChange(async (v) => {
          this.plugin.settings.skipClosedIssues = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Sync on startup")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.syncOnStartup).onChange(async (v) => {
          this.plugin.settings.syncOnStartup = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Auto-sync interval (minutes)")
      .setDesc("0 = disabled.")
      .addText((t) =>
        t
          .setValue(String(this.plugin.settings.syncIntervalMinutes))
          .onChange(async (v) => {
            this.plugin.settings.syncIntervalMinutes = parseInt(v) || 0;
            await this.plugin.saveSettings();
          })
      );
  }
}
