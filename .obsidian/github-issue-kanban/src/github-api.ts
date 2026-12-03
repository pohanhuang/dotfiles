import { requestUrl } from "obsidian";
import { GitHubIssue, GitHubPullRequest } from "./types";
import { parsePullRequestUrls } from "./pr-relations";

interface TimelineEvent {
  event: string;
  source?: {
    issue?: {
      html_url?: string;
      pull_request?: unknown;
    };
  };
}

export class GitHubApi {
  constructor(private token: string) {}

  private async get<T>(path: string): Promise<T> {
    const resp = await requestUrl({
      url: `https://api.github.com${path}`,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      throw: false,
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new Error(`GitHub API ${resp.status}: ${path} ${resp.text.slice(0, 200)}`);
    }
    return resp.json as T;
  }

  private async getPages<T>(path: string): Promise<T[]> {
    const items: T[] = [];
    const separator = path.includes("?") ? "&" : "?";
    for (let page = 1; ; page++) {
      const batch = await this.get<T[]>(`${path}${separator}per_page=100&page=${page}`);
      items.push(...batch);
      if (batch.length < 100) return items;
    }
  }

  /** Sub-issue progress ships in sub_issues_summary, so the list response is all we need. */
  async fetchAssignedIssues(repo: string, username: string): Promise<GitHubIssue[]> {
    const [owner, name] = repo.split("/");
    const issues = await this.getPages<GitHubIssue>(
      `/repos/${owner}/${name}/issues?assignee=${encodeURIComponent(username)}&state=all`
    );
    return issues.filter((issue) => !issue.pull_request);
  }

  /** GitHub-recognized cross references plus PR URLs deliberately pasted into the note. */
  async fetchRelatedPullRequestUrls(
    repo: string,
    issueNumber: number,
    noteBody: string
  ): Promise<string[]> {
    const urls = new Set(parsePullRequestUrls(noteBody));
    try {
      const events = await this.getPages<TimelineEvent>(
        `/repos/${repo}/issues/${issueNumber}/timeline`
      );
      for (const event of events) {
        const source = event.event === "cross-referenced" ? event.source?.issue : undefined;
        if (source?.pull_request && source.html_url) {
          for (const url of parsePullRequestUrls(source.html_url)) urls.add(url);
        }
      }
    } catch {
      // Manual links remain useful when timeline access is unavailable.
    }
    return [...urls];
  }

  async fetchReviewRequestedPRUrls(username: string): Promise<string[]> {
    const results = await this.get<{ items: Array<{ html_url: string }> }>(
      `/search/issues?q=is:pr+review-requested:${encodeURIComponent(username)}&per_page=100`
    );
    return results.items.map((item) => item.html_url);
  }

  async fetchPullRequest(url: string): Promise<GitHubPullRequest> {
    const match = url.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)$/);
    if (!match) throw new Error(`Invalid GitHub PR URL: ${url}`);
    const [, owner, repo, number] = match;
    const path = `/repos/${owner}/${repo}/pulls/${number}`;
    const [pull, reviews, reviewComments] = await Promise.all([
      this.get<Omit<GitHubPullRequest, "reviews" | "reviewComments">>(path),
      this.getPages<GitHubPullRequest["reviews"][number]>(`${path}/reviews`),
      this.getPages<GitHubPullRequest["reviewComments"][number]>(`${path}/comments`),
    ]);
    return { ...pull, reviews, reviewComments };
  }
}
