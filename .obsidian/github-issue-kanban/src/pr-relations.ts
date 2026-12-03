export interface RelatedPullRequest {
  localPath: string;
  number: number;
  title: string;
  state: string;
  author: string;
  repo: string;
  mergedAt: string | null;
  githubUrl: string;
  description: string | null;
  approvedReviews: number;
  changesRequested: number;
  reviewComments: number;
}

export interface PrPreview {
  problem?: string;
  solution?: string;
  summary?: string;
}

const PR_URL = /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/g;
const BLOCK_ORDER = ["parent", "related-prs", "sub-issues"];

export function parsePullRequestUrls(text: string): string[] {
  const urls = new Set<string>();
  for (const match of text.matchAll(PR_URL)) {
    urls.add(`https://github.com/${match[1]}/${match[2]}/pull/${match[3]}`);
  }
  return [...urls];
}

function withoutHtmlComments(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, "");
}

export function excerpt(description: string | null, maxLength = 280): string {
  const first = withoutHtmlComments(description ?? "")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .find(Boolean);
  if (!first) return "";
  return first.length > maxLength ? `${first.slice(0, maxLength - 1)}…` : first;
}

function section(body: string, title: string): string {
  const lines = withoutHtmlComments(body).split("\n");
  const start = lines.findIndex((line) => new RegExp(`^#{1,6}\\s*${title}\\s*:?\\s*$`, "i").test(line));
  if (start < 0) return "";
  const afterHeading = lines.slice(start + 1);
  const nextHeading = afterHeading.findIndex((line) => /^#{1,6}\s/.test(line));
  const content = (nextHeading < 0 ? afterHeading : afterHeading.slice(0, nextHeading))
    .join("\n")
    .trim();
  return excerpt(content);
}

export function prPreview(description: string | null): PrPreview {
  const body = description ?? "";
  const problem = section(body, "Problem");
  const solution = section(body, "Solution");
  if (problem || solution) return { ...(problem ? { problem } : {}), ...(solution ? { solution } : {}) };
  const summary = excerpt(body);
  return summary ? { summary } : {};
}

function blockPattern(name: string): RegExp {
  const htmlStart = `<!-- github-issue-kanban:${name}:start -->`;
  const htmlEnd = `<!-- github-issue-kanban:${name}:end -->`;
  const commentStart = `%% github-issue-kanban:${name}:start %%`;
  const commentEnd = `%% github-issue-kanban:${name}:end %%`;
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?:${escape(htmlStart)}|${escape(commentStart)})\\n?([\\s\\S]*?)(?:${escape(htmlEnd)}|${escape(commentEnd)})\\n?`,
    "g"
  );
}

function renderBlock(name: string, content: string): string {
  return `%% github-issue-kanban:${name}:start %%\n${content.trim()}\n%% github-issue-kanban:${name}:end %%`;
}

/** Rewrites known plugin blocks before Learn; everything else remains user-owned. */
export function replaceManagedBlock(body: string, name: string, content: string | null): string {
  const blocks = new Map<string, string>();
  let clean = body;
  for (const blockName of BLOCK_ORDER) {
    clean = clean.replace(blockPattern(blockName), (_, existing: string) => {
      blocks.set(blockName, existing.trim());
      return "";
    });
  }
  if (content) blocks.set(name, content.trim());
  else blocks.delete(name);

  const managed = BLOCK_ORDER
    .filter((blockName) => blocks.has(blockName))
    .map((blockName) => renderBlock(blockName, blocks.get(blockName) ?? ""));

  const anchor = clean.search(/^## Learn\b/m);
  const before = anchor < 0 ? clean : clean.slice(0, anchor);
  const after = anchor < 0 ? "" : clean.slice(anchor);
  return [before.trimEnd(), ...managed, after.trim()].filter(Boolean).join("\n\n") + "\n";
}

function date(value: string | null): string | null {
  return value ? value.slice(0, 10) : null;
}

export function renderRelatedPullRequests(entries: RelatedPullRequest[]): string | null {
  if (entries.length === 0) return null;
  const lines = entries.map((pr) => {
    const when = date(pr.mergedAt);
    const details = [pr.state, `@${pr.author}`, `\`${pr.repo}\``, ...(when ? [when] : []), `[GitHub ↗](${pr.githubUrl})`].join(" · ");
    const preview = prPreview(pr.description);
    const reviewSummary = [
      ...(pr.approvedReviews ? [`${pr.approvedReviews} approved`] : []),
      ...(pr.changesRequested ? [`${pr.changesRequested} changes requested`] : []),
      `${pr.reviewComments} review comments`,
    ].join(" · ");
    return [
      `> ### [[${pr.localPath}|#${pr.number} ${pr.title}]]`,
      `> ${details}`,
      ...(preview.problem ? [">", `> **Problem** — ${preview.problem}`] : []),
      ...(preview.solution ? [`> **Solution** — ${preview.solution}`] : []),
      ...(preview.summary ? [">", `> ${preview.summary}`] : []),
      ">",
      `> **Reviews** · ${reviewSummary}`,
    ].join("\n");
  });
  return [`> [!summary]- Related pull requests (${entries.length})`, ...lines].join("\n\n");
}
