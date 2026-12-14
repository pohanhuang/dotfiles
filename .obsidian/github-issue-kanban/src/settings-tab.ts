import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type GithubIssueKanban from "./main";
import { jiraSecretId } from "./jira-sync";
import { GITHUB_SECRET_ID, normalizeBoardViewType } from "./types";

export class SettingsTab extends PluginSettingTab {
  constructor(app: App, private plugin: GithubIssueKanban) {
    super(app, plugin);
  }

  private addTokenSetting(service: "GitHub" | "Jira", secretId: () => string) {
    const setting = new Setting(this.containerEl).setName(`${service} personal access token`);
    const secrets = this.app.secretStorage;
    if (!secrets) {
      setting.setDesc("Requires Obsidian 1.11.4 or later.");
      return;
    }

    const storage = service === "Jira" ? "Obsidian Secret Storage for the Jira server in the board URL" : "Obsidian Secret Storage";
    let input: HTMLInputElement;
    setting
      .setDesc(`Stored in ${storage}. Leave blank to keep the existing token.`)
      .addText((t) => {
        input = t.inputEl;
        input.type = "password";
        input.autocomplete = "off";
      })
      .addButton((button) => button.setButtonText("Save token").onClick(() => {
        const token = input.value.trim();
        if (!token) return;
        try {
          const id = secretId();
          try {
            secrets.setSecret(id, token);
          } catch {
            throw new Error("Obsidian Secret Storage could not save the token.");
          }
          input.value = "";
          new Notice(`${service} token saved.`);
        } catch (e) {
          new Notice(`Could not save the ${service} token: ${(e as Error).message}`);
        }
      }));
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    this.addTokenSetting("GitHub", () => GITHUB_SECRET_ID);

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

    new Setting(containerEl).setName("Jira").setHeading();

    new Setting(containerEl)
      .setName("Jira board URL")
      .setDesc("Jira Data Center RapidBoard link with the quick filter selected.")
      .addText((t) => t.setValue(this.plugin.settings.jiraBoardUrl).onChange(async (v) => {
        this.plugin.settings.jiraBoardUrl = v.trim();
        await this.plugin.saveSettings();
      }));

    this.addTokenSetting("Jira", () => jiraSecretId(this.plugin.settings.jiraBoardUrl));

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
      .setName("Task Board Base path")
      .setDesc("Generated only if missing; existing Bases customizations are preserved.")
      .addText((t) =>
        t.setValue(this.plugin.settings.basePath).onChange(async (v) => {
          this.plugin.settings.basePath = v.trim() || "Bases/GitHub Issues.base";
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Board view type")
      .setDesc("base-board for Base Board, kanbase for Kanbase.")
      .addText((t) =>
        t.setValue(this.plugin.settings.boardViewType).onChange(async (v) => {
          this.plugin.settings.boardViewType = normalizeBoardViewType(v);
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl).setName("Sync").setHeading();

    new Setting(containerEl)
      .setName("Skip closed issues")
      .setDesc("Skip rewriting closed issues until their upstream metadata changes.")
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
