import { App, TFile, normalizePath, parseYaml, stringifyYaml } from "obsidian";
import { GitHubApi } from "./github-api";
import { PrSyncManager } from "./pr-sync";
import { replaceManagedBlock } from "./pr-relations";
import {
  PluginSettings,
  GitHubIssue,
  MINE_KEYS,
  TOTAL_KEYS,
  boardTitle,
} from "./types";

interface ParsedNote {
  frontmatter: Record<string, unknown>;
  body: string;
}

export class SyncManager {
  /** Set while sync is writing, so the vault watcher does not race its counts. */
  syncing = false;

  constructor(private app: App, private settings: PluginSettings) {}

  async sync(
    api: GitHubApi,
    onProgress?: (msg: string) => void
  ): Promise<{ written: number; skipped: number; prsWritten: number; prsFailed: number }> {
    const fetched: Array<{ repo: string; issue: GitHubIssue }> = [];
    for (const repo of this.settings.repositories) {
      onProgress?.(`Fetching ${repo}…`);
      for (const issue of await api.fetchAssignedIssues(repo, this.settings.githubUsername)) {
        fetched.push({ repo, issue });
      }
    }

    const index = this.indexByGithubUrl();
    const children = this.groupByParent(fetched.map((f) => f.issue));

    let written = 0;
    let skipped = 0;
    let prsWritten = 0;
    let prsFailed = 0;
    const syncedIssues: Array<{ file: TFile; url: string; repo: string; number: number }> = [];
    this.syncing = true;
    try {
      for (const { repo, issue } of fetched) {
        const existing = index.get(issue.html_url);
        const file = this.isSettled(issue, existing)
          ? existing
          : await this.upsert(repo, issue, existing, children.get(issue.html_url) ?? [], index);
        if (file) syncedIssues.push({ file, url: issue.html_url, repo, number: issue.number });
        if (this.isSettled(issue, existing)) skipped++;
        else written++;
      }
      const prManager = new PrSyncManager(this.app, this.settings);
      const prResult = await prManager.sync(api, syncedIssues);
      const reviewUrls = await api.fetchReviewRequestedPRUrls(this.settings.githubUsername);
      const reviewResult = await prManager.syncReviewRequested(api, reviewUrls);
      prsWritten = prResult.written + reviewResult.written;
      prsFailed = prResult.failed.length + reviewResult.failed.length;
      await this.writeRelationshipBlocks();
    } finally {
      this.syncing = false;
    }
    return { written, skipped, prsWritten, prsFailed };
  }

  async syncPRsOnly(
    api: GitHubApi,
    onProgress?: (msg: string) => void
  ): Promise<{ written: number; failed: number }> {
    onProgress?.("Fetching PRs…");
    const prManager = new PrSyncManager(this.app, this.settings);
    const syncedIssues: Array<{ file: TFile; url: string; repo: string; number: number }> = [];
    const prResult = await prManager.sync(api, syncedIssues);
    onProgress?.("Fetching review-requested PRs…");
    const reviewUrls = await api.fetchReviewRequestedPRUrls(this.settings.githubUsername);
    const reviewResult = await prManager.syncReviewRequested(api, reviewUrls);
    return {
      written: prResult.written + reviewResult.written,
      failed: prResult.failed.length + reviewResult.failed.length,
    };
  }

  /** parent_issue_url ships with every issue, so the hierarchy costs no extra requests. */
  private groupByParent(issues: GitHubIssue[]): Map<string, GitHubIssue[]> {
    const map = new Map<string, GitHubIssue[]>();
    for (const issue of issues) {
      const parent = this.toHtmlUrl(issue.parent_issue_url);
      if (!parent) continue;
      const list = map.get(parent);
      if (list) list.push(issue);
      else map.set(parent, [issue]);
    }
    return map;
  }

  private toHtmlUrl(apiUrl: string | null | undefined): string | null {
    if (!apiUrl) return null;
    const m = apiUrl.match(/repos\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)/);
    return m ? `https://github.com/${m[1]}/${m[2]}/issues/${m[3]}` : null;
  }

  private issueNumber(url: string): number | null {
    const n = Number(url.match(/\/issues\/(\d+)$/)?.[1]);
    return Number.isFinite(n) ? n : null;
  }

  /** Progress counts only issues assigned to you: 3/3, not 3/9. */
  private isDone(issue: GitHubIssue, index: Map<string, TFile>): boolean {
    if (issue.state === "closed") return true;
    const file = index.get(issue.html_url);
    if (!file) return false;
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    return fm?.[this.settings.statusProperty] === this.settings.doneStatus;
  }

  /** A closed issue whose note already matches GitHub will never change again. */
  private isSettled(issue: GitHubIssue, existing: TFile | undefined): boolean {
    if (!this.settings.skipClosedIssues || !existing) return false;
    if (issue.state !== "closed") return false;
    const fm = this.app.metadataCache.getFileCache(existing)?.frontmatter;
    if (fm?.["github_state"] !== "closed") return false;
    return (fm?.["parent_issue"] ?? null) === this.toHtmlUrl(issue.parent_issue_url);
  }

  /** Match notes by github_url frontmatter, so renames and manual notes still link up. */
  private indexByGithubUrl(): Map<string, TFile> {
    const map = new Map<string, TFile>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const url = this.app.metadataCache.getFileCache(file)?.frontmatter?.["github_url"];
      if (typeof url === "string") map.set(url, file);
    }
    return map;
  }

  private async upsert(
    repo: string,
    issue: GitHubIssue,
    existing: TFile | undefined,
    kids: GitHubIssue[],
    index: Map<string, TFile>
  ): Promise<TFile> {
    const githubFields: Record<string, unknown> = {
      github_url: issue.html_url,
      repo,
      number: issue.number,
      github_state: issue.state,
      assignees: issue.assignees.map((a) => a.login),
      labels: issue.labels.map((l) => l.name),
      parent_issue: this.toHtmlUrl(issue.parent_issue_url),
      synced_at: new Date().toISOString(),
    };
    const parent = githubFields.parent_issue as string | null;
    const title = existing?.basename ?? this.fileName(issue.title, issue.number);
    let cardTitle: string | undefined;
    if (kids.length > 0) {
      const done = kids.filter((k) => this.isDone(k, index)).length;
      githubFields.sub_issues_mine = kids.length;
      githubFields.sub_issues_mine_done = done;
      cardTitle = boardTitle(title, done, kids.length);
    }
    const parentNumber = parent ? this.issueNumber(parent) : null;
    if (cardTitle) githubFields.board_title = cardTitle;
    const summary = issue.sub_issues_summary;
    if (summary && summary.total > 0) {
      githubFields.sub_issues_total = summary.total;
      githubFields.sub_issues_closed = summary.completed;
    }

    if (existing) {
      const parsed = this.parse(await this.app.vault.read(existing));
      const merged = { ...parsed.frontmatter, ...githubFields };
      const tags = Array.isArray(merged.tags)
        ? merged.tags.filter((tag): tag is string => typeof tag === "string")
        : typeof merged.tags === "string"
          ? [merged.tags]
          : [];
      const userTags = tags.filter((tag) => tag !== "Epic" && !/^Parent #\d+$/.test(tag));
      merged.tags = [
        ...new Set([
          ...userTags,
          ...(summary?.total ? ["Epic"] : []),
          ...(parentNumber ? [`Parent #${parentNumber}`] : []),
        ]),
      ];
      if (kids.length === 0) for (const k of MINE_KEYS) delete merged[k];
      if (!cardTitle) delete merged.board_title;
      if (!summary?.total) for (const k of TOTAL_KEYS) delete merged[k];
      if (!merged.parent_issue) delete merged.parent_issue;
      await this.app.vault.modify(existing, this.serialize(merged, parsed.body));
      return existing;
    }

    const project = this.projectName(repo);
    const frontmatter: Record<string, unknown> = {
      category: [this.settings.categoryValue],
      [this.settings.statusProperty]: this.settings.defaultStatus,
      Project: [project],
      tags: [
        project,
        ...(summary?.total ? ["Epic"] : []),
        ...(parentNumber ? [`Parent #${parentNumber}`] : []),
      ],
      ...githubFields,
    };
    if (!frontmatter.parent_issue) delete frontmatter.parent_issue;

    const folder = normalizePath(this.settings.issueFolder);
    if (!this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder).catch(() => {});
    }
    const body = this.settings.bodyTemplate.replace(/\{\{url\}\}/g, issue.html_url);
    const path = normalizePath(`${folder}/${this.fileName(issue.title, issue.number)}.md`);
    return this.app.vault.create(path, this.serialize(frontmatter, body));
  }

  private projectName(repo: string): string {
    const owner = repo.split("/")[0];
    return owner.charAt(0).toUpperCase() + owner.slice(1);
  }

  private fileName(title: string, number: number): string {
    const safe = title.replace(/[\\/:*?"<>|#^]/g, "").trim().slice(0, 120);
    return safe.length > 0 ? safe : `Issue ${number}`;
  }

  private parse(content: string): ParsedNote {
    const match = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    if (!match) return { frontmatter: {}, body: content.replace(/^\n+/, "") };
    const body = match[2].replace(/^\n+/, "");
    try {
      return { frontmatter: parseYaml(match[1]) ?? {}, body };
    } catch {
      return { frontmatter: {}, body };
    }
  }

  private serialize(frontmatter: Record<string, unknown>, body: string): string {
    return `---\n${stringifyYaml(frontmatter).trimEnd()}\n---\n\n${body}`;
  }

  private replaceBlock(body: string, name: string, content: string | null): string {
    return replaceManagedBlock(body, name, content);
  }

  /** Sync-owned relation blocks leave the rest of each note's body untouched. */
  private async writeRelationshipBlocks(): Promise<void> {
    const folder = normalizePath(this.settings.issueFolder) + "/";
    const notes: Array<{ file: TFile; fm: Record<string, unknown>; body: string }> = [];

    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!file.path.startsWith(folder)) continue;
      const parsed = this.parse(await this.app.vault.read(file));
      if (typeof parsed.frontmatter.github_url !== "string") continue;
      notes.push({ file, fm: parsed.frontmatter, body: parsed.body });
    }

    const byUrl = new Map(notes.map((note) => [note.fm.github_url as string, note]));
    const children = new Map<string, typeof notes>();
    for (const note of notes) {
      const parent = note.fm.parent_issue;
      if (typeof parent !== "string" || !byUrl.has(parent)) continue;
      const list = children.get(parent) ?? [];
      list.push(note);
      children.set(parent, list);
    }

    const bodies = new Map(notes.map((note) => [note.file.path, note.body]));
    for (const note of notes) {
      const parent = note.fm.parent_issue;
      const parentNote = typeof parent === "string" ? byUrl.get(parent) : undefined;
      const content = parentNote
        ? `> [!info]- Parent issue\n> [[${parentNote.file.path}|#${parentNote.fm.number ?? "?"} ${parentNote.file.basename}]]`
        : null;
      bodies.set(note.file.path, this.replaceBlock(bodies.get(note.file.path) ?? "", "parent", content));
    }

    for (const parent of notes) {
      const kids = children.get(parent.fm.github_url as string) ?? [];
      const content = kids.length
        ? `> [!note]- Sub-issues (${kids.length})\n${kids
            .sort((a, b) => Number(a.fm.number) - Number(b.fm.number))
            .map((kid) => {
              const done =
                kid.fm.github_state === "closed" ||
                kid.fm[this.settings.statusProperty] === this.settings.doneStatus;
              return `> - [${done ? "x" : " "}] [[${kid.file.path}|#${kid.fm.number ?? "?"} ${kid.file.basename}]] — ${kid.fm[this.settings.statusProperty] ?? ""}`;
            })
            .join("\n")}`
        : null;
      bodies.set(
        parent.file.path,
        this.replaceBlock(bodies.get(parent.file.path) ?? "", "sub-issues", content)
      );
    }

    for (const note of notes) {
      const body = bodies.get(note.file.path) ?? note.body;
      if (body !== note.body) {
        await this.app.vault.modify(note.file, this.serialize(note.fm, body));
      }
    }
  }

  async setStatus(file: TFile, status: string): Promise<void> {
    const parent = this.app.metadataCache.getFileCache(file)?.frontmatter?.["parent_issue"];
    await this.app.fileManager.processFrontMatter(file, (fm) => {
      fm[this.settings.statusProperty] = status;
    });
    if (typeof parent === "string") await this.recountEpic(parent, file, status);
  }

  /** Keep the epic's stored progress fresh so Bases does not lag behind the board. */
  async recountEpic(parentUrl: string, changed?: TFile, newStatus?: string): Promise<void> {
    let epic: TFile | null = null;
    const kids: TFile[] = [];

    for (const file of this.app.vault.getMarkdownFiles()) {
      const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (!fm) continue;
      if (fm["github_url"] === parentUrl) epic = file;
      if (fm["parent_issue"] === parentUrl) kids.push(file);
    }
    if (!epic || kids.length === 0) return;

    const done = kids.filter((k) => {
      const fm = this.app.metadataCache.getFileCache(k)?.frontmatter;
      const status = k === changed ? newStatus : fm?.[this.settings.statusProperty];
      return status === this.settings.doneStatus || fm?.["github_state"] === "closed";
    }).length;

    const fm = this.app.metadataCache.getFileCache(epic)?.frontmatter;
    const title = boardTitle(epic.basename, done, kids.length);
    const unchanged =
      fm?.["sub_issues_mine"] === kids.length &&
      fm?.["sub_issues_mine_done"] === done &&
      fm?.["board_title"] === title;
    if (!unchanged) {
      await this.app.fileManager.processFrontMatter(epic, (f) => {
        f["sub_issues_mine"] = kids.length;
        f["sub_issues_mine_done"] = done;
        f["board_title"] = title;
      });
    }
    await this.writeRelationshipBlocks();
  }

  /** One-time migration: link notes that reference an issue URL in their body. */
  async adoptExistingNotes(): Promise<number> {
    const folder = normalizePath(this.settings.issueFolder) + "/";
    const urlPattern = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+/;
    let adopted = 0;

    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!file.path.startsWith(folder)) continue;
      if (this.app.metadataCache.getFileCache(file)?.frontmatter?.["github_url"]) continue;

      const match = (await this.app.vault.read(file)).match(urlPattern);
      if (!match) continue;

      await this.app.fileManager.processFrontMatter(file, (fm) => {
        fm["github_url"] = match[0];
      });
      adopted++;
    }
    return adopted;
  }

  /**
   * Bases reads note frontmatter directly, so the .base file is pure view config.
   * Written once only: colours, card size and collapsed columns are edited in the
   * Bases UI and would be destroyed by regenerating it on every sync.
   */
  private async writeYamlBase(path: string, content: object, force: boolean): Promise<string | null> {
    const dir = path.substring(0, path.lastIndexOf("/"));
    if (dir && !this.app.vault.getAbstractFileByPath(dir)) {
      await this.app.vault.createFolder(dir).catch(() => {});
    }
    const existing = this.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!force && existing) return null;
    const yaml = stringifyYaml(content);
    if (existing) await this.app.vault.modify(existing, yaml);
    else await this.app.vault.create(path, yaml);
    return path;
  }

  async writeBaseFile(force = false): Promise<string | null> {
    const path = normalizePath(this.settings.basePath);
    const { issueFolder, prFolder, statusProperty, columns, boardViewType, categoryValue } = this.settings;
    const issueFilter = [`file.folder == "${issueFolder}"`, `category.contains("${categoryValue}")`];
    const base = {
      formulas: {
        progress: `if(sub_issues_mine, sub_issues_mine_done + "/" + sub_issues_mine, "")`,
        progress_all: `if(sub_issues_total, sub_issues_closed + "/" + sub_issues_total, "")`,
      },
      properties: {
        [statusProperty]: { displayName: "Status" },
        "formula.progress": { displayName: "Mine" },
        "formula.progress_all": { displayName: "All" },
        github_state: { displayName: "GitHub" },
      },
      views: [
        {
          type: boardViewType,
          name: "Board",
          filters: { and: issueFilter },
          groupBy: { property: statusProperty, direction: "ASC" },
          sort: [
            { property: statusProperty, direction: "ASC" },
            { property: "file.name", direction: "DESC" },
          ],
          boardColumns: columns,
          columnColors: {
            "Backlog": "#6e7681",
            "In Progress": "#1f6feb",
            "Help Test": "#d29922",
            "In Review": "#db6d28",
            "Done": "#238636",
            "Take Notes": "#1b7c83",
            "Drop": "#6e7681",
          },
          cardTitleProperty: "board_title",
          hideEmptyGroups: false,
          cardOpenBehavior: "active",
        },
        {
          type: "table",
          name: "Epics",
          filters: { and: [...issueFilter, "sub_issues_total"] },
          order: [
            "file.name",
            statusProperty,
            "formula.progress",
            "formula.progress_all",
            "repo",
          ],
        },
        {
          type: "table",
          name: "All",
          filters: { and: issueFilter },
          order: ["file.name", statusProperty, "github_state", "formula.progress", "repo"],
          sort: [{ property: "number", direction: "DESC" }],
        },
      ],
    };

    await this.writeYamlBase(path, base, force);

    const prReviewPath = normalizePath(this.settings.prReviewBasePath);
    const prReviewBase = {
      filters: { and: [`file.folder == "${prFolder}"`, `review_status != "ignored"`] },
      views: [
        {
          type: "kanban",
          name: "Review Board",
          groupBy: { property: "review_status", direction: "ASC" },
          boardColumns: ["open", "In Progress", "merged"],
          columnColors: {
            open: "#238636",
            "In Progress": "#d29922",
            merged: "#8957e5",
          },
          cardTitleProperty: "title",
          hideEmptyGroups: false,
          cardOpenBehavior: "active",
          sort: [{ property: "number", direction: "DESC" }],
        },
      ],
    };
    await this.writeYamlBase(prReviewPath, prReviewBase, force);

    return path;
  }
}
