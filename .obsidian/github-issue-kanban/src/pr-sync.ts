import { App, TFile, normalizePath, stringifyYaml } from "obsidian";
import { GitHubApi } from "./github-api";
import { GitHubPullRequest, PluginSettings } from "./types";
import {
  RelatedPullRequest,
  renderRelatedPullRequests,
  replaceManagedBlock,
} from "./pr-relations";

interface SyncedIssue {
  file: TFile;
  url: string;
  repo: string;
  number: number;
}

export class PrSyncManager {
  constructor(private app: App, private settings: PluginSettings) {}

  async sync(
    api: GitHubApi,
    issues: SyncedIssue[]
  ): Promise<{ written: number; failed: Error[] }> {
    const prIssues = new Map<string, SyncedIssue[]>();
    for (const issue of issues) {
      const body = await this.app.vault.read(issue.file);
      for (const url of await api.fetchRelatedPullRequestUrls(issue.repo, issue.number, body)) {
        const related = prIssues.get(url) ?? [];
        related.push(issue);
        prIssues.set(url, related);
      }
    }

    const localPrs = this.indexByGithubUrl();
    const entries = new Map<string, RelatedPullRequest>();
    const failed: Error[] = [];
    let written = 0;

    for (const [url] of prIssues) {
      try {
        const pr = await api.fetchPullRequest(url);
        const existingFile = localPrs.get(url);
        // Never create notes for issue-related PRs — only build entries for callouts
        if (existingFile) entries.set(url, this.toEntry(pr, existingFile));
        else entries.set(url, this.toEntry(pr, { path: url } as TFile));
      } catch (error) {
        failed.push(error instanceof Error ? error : new Error(String(error)));
      }
    }

    for (const issue of issues) {
      const related = [...prIssues]
        .filter(([, linkedIssues]) => linkedIssues.some((linked) => linked.url === issue.url))
        .map(([url]) => entries.get(url))
        .filter((entry): entry is RelatedPullRequest => Boolean(entry));
      await this.writeIssueCallout(issue.file, related);
    }

    return { written, failed };
  }

  async syncReviewRequested(
    api: GitHubApi,
    prUrls: string[]
  ): Promise<{ written: number; failed: Error[] }> {
    const ignored = new Set(this.settings.ignoredPRRepos);
    const localPrs = this.indexByGithubUrl();
    const failed: Error[] = [];
    let written = 0;
    for (const url of prUrls) {
      const repoMatch = url.match(/github\.com\/([\.\w-]+\/[\.\w-]+)\/pull/);
      if (repoMatch && ignored.has(repoMatch[1])) continue;
      try {
        const pr = await api.fetchPullRequest(url);
        const repo = this.repoFromUrl(pr.html_url);
        await this.upsert(pr, repo, [], localPrs.get(url));
        written++;
      } catch (error) {
        failed.push(error instanceof Error ? error : new Error(String(error)));
      }
    }
    return { written, failed };
  }

  private indexByGithubUrl(): Map<string, TFile> {
    const index = new Map<string, TFile>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const url = this.app.metadataCache.getFileCache(file)?.frontmatter?.["github_url"];
      if (typeof url === "string" && url.includes("/pull/")) index.set(url, file);
    }
    return index;
  }

  private async upsert(pr: GitHubPullRequest, repo: string, relatedIssues: string[], existing?: TFile): Promise<TFile> {
    const existingReviewStatus = existing
      ? this.app.metadataCache.getFileCache(existing)?.frontmatter?.["review_status"]
      : undefined;
    const content = this.render(pr, repo, relatedIssues, existingReviewStatus);
    if (existing) {
      await this.app.vault.modify(existing, content);
      return existing;
    }

    const folder = normalizePath(this.settings.prFolder);
    if (!this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder).catch(() => {});
    }
    return this.app.vault.create(
      normalizePath(`${folder}/${repo.replace("/", "-")}-${pr.number}.md`),
      content
    );
  }

  private render(pr: GitHubPullRequest, repo: string, relatedIssues: string[], existingReviewStatus?: string): string {
    const state = pr.merged_at ? "merged" : pr.state;
    const review_status = state !== "open" ? "merged" : (existingReviewStatus ?? "open");
    const frontmatter = stringifyYaml({
      github_url: pr.html_url,
      repo,
      number: pr.number,
      title: pr.title,
      tags: [repo],
      state,
      review_status,
      author: pr.user?.login ?? "",
      labels: pr.labels.map((label) => label.name),
      related_issues: relatedIssues,
      created_at: pr.created_at,
      updated_at: pr.updated_at,
      synced_at: new Date().toISOString(),
    }).trimEnd();
    const reviews = pr.reviews.length
      ? pr.reviews.map((review) => `- @${review.user?.login ?? "unknown"} — ${review.state}${review.body ? `\n  ${review.body}` : ""}`).join("\n")
      : "- None";
    const comments = pr.reviewComments.length
      ? pr.reviewComments
          .map(
            (comment) =>
              `- @${comment.user?.login ?? "unknown"} — \`${comment.path}:${comment.line ?? comment.original_line ?? "?"}\`\n  ${comment.body}`
          )
          .join("\n")
      : "- None";
    return `---\n${frontmatter}\n---\n\n# ${pr.title}\n\nGitHub: ${pr.html_url}\n\n## Description\n${pr.body ?? ""}\n\n## Reviews\n${reviews}\n\n## Review comments\n${comments}\n`;
  }

  private async writeIssueCallout(file: TFile, entries: RelatedPullRequest[]): Promise<void> {
    const content = await this.app.vault.read(file);
    const updated = replaceManagedBlock(content, "related-prs", renderRelatedPullRequests(entries));
    if (updated !== content) await this.app.vault.modify(file, updated);
  }

  private toEntry(pr: GitHubPullRequest, file: TFile): RelatedPullRequest {
    return {
      localPath: file.path.replace(/\.md$/, ""),
      number: pr.number,
      title: pr.title,
      state: pr.merged_at ? "Merged" : pr.state,
      author: pr.user?.login ?? "unknown",
      repo: this.repoFromUrl(pr.html_url),
      mergedAt: pr.merged_at,
      githubUrl: pr.html_url,
      description: pr.body,
      approvedReviews: pr.reviews.filter((review) => review.state.toLowerCase() === "approved").length,
      changesRequested: pr.reviews.filter((review) => review.state.toLowerCase() === "changes_requested").length,
      reviewComments: pr.reviewComments.length,
    };
  }

  private repoFromUrl(url: string): string {
    const match = url.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/\d+$/);
    if (!match) throw new Error(`Invalid GitHub PR URL: ${url}`);
    return `${match[1]}/${match[2]}`;
  }
}
