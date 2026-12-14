import type { JiraIssue } from "./jira-api";
import type { PluginSettings } from "./types";

export const JIRA_FOLDER = "Sources/Jira/Issues";

// Jira uses its own formatting syntax. Keep imported content literal, not executable Obsidian markup.
function literal(text: string) {
  let size = 3;
  for (const run of text.match(/`+/g) ?? []) size = Math.max(size, run.length + 1);
  const fence = "`".repeat(size);
  return `${fence}text\n${text}\n${fence}`;
}

function quote(text: string) {
  return text.split(/\r\n|[\r\n\u2028\u2029]/).map((line) => line ? `> ${line}` : ">").join("\n");
}

export function updateJiraBody(issue: JiraIssue, body: string): string {
  const discussion = issue.comments.map((comment) => {
    const displayName = comment.author?.displayName;
    const author = typeof displayName === "string" && displayName.trim()
      ? displayName.replace(/\s+/g, " ").trim().replace(/[\\`*_=[\]<>~!%&|]/g, "\\$&")
      : "Unknown author";
    const link = `${issue.url}?focusedCommentId=${comment.id}#comment-${comment.id}`;
    return `${author} · ${new Date(comment.created).toISOString()} · [Open comment in Jira](<${link}>)\n\n${literal(comment.body)}`;
  }).join("\n\n");
  const callout = quote(`[!note]- Jira discussion (${issue.comments.length})\n\n${discussion || "No visible Jira comments."}`);
  const description = issue.fields.description;
  const block = ["%% task-kanban:jira-content:start %%", "## Jira description", "",
    description ? quote(literal(description)) : "No Jira description.", "", callout, "%% task-kanban:jira-content:end %%"].join("\n");
  const markers = [...body.matchAll(/^%% task-kanban:jira-content:(start|end) %%\r?$/gm)];
  if (!markers.length) return body ? `${block}\n\n${body}` : `${block}\n`;
  const [start, end] = markers;
  if (markers.length !== 2 || start[1] !== "start" || end[1] !== "end") {
    throw new Error(`Jira content markers are damaged in ${issue.key}; the note was not updated.`);
  }
  return body.slice(0, start.index) + block + body.slice(end.index! + end[0].length);
}

export function planJiraSync(issues: JiraIssue[], notes: Array<{
  path: string;
  frontmatter?: Record<string, unknown>;
}>) {
  const byUrl = new Map<string, string>();
  const active = new Map<string, string>();
  for (const { path, frontmatter } of notes) {
    if (typeof frontmatter?.jira_url !== "string") continue;
    byUrl.set(frontmatter.jira_url, path);
    if (frontmatter.jira_on_board === true) active.set(path, frontmatter.jira_url);
  }
  const urls = new Set(issues.map((issue) => issue.url));
  return {
    updates: issues.map((issue) => ({ issue, path: byUrl.get(issue.url) })),
    inactive: [...active].filter(([, url]) => !urls.has(url)).map(([path, url]) => ({ path, url })),
  };
}

export function jiraNoteUpdate(
  issue: JiraIssue, settings: PluginSettings, syncedAt: string, existing?: Record<string, unknown>,
) {
  const storedTags = existing?.tags ?? existing?.tag;
  const tags = Array.isArray(storedTags) ? storedTags : typeof storedTags === "string"
    ? storedTags.split(",").map((tag) => tag.trim()).filter(Boolean) : [];
  const projectTag = /^NVSHAS-\d+$/.test(issue.key) && !tags.some((tag) =>
    typeof tag === "string" && tag.replace(/^#/, "").toLowerCase() === "neuvector");
  return {
    frontmatter: {
      ...(existing ?? { category: [settings.categoryValue], [settings.statusProperty]: settings.defaultStatus }),
      ...(projectTag ? { tags: [...tags, "Neuvector"] } : {}),
      jira_url: issue.url,
      jira_key: issue.key,
      jira_summary: issue.fields.summary,
      jira_status: issue.fields.status.name,
      jira_assignee: issue.fields.assignee?.displayName ?? null,
      jira_labels: issue.fields.labels,
      jira_on_board: true,
      issue_updated_at: new Date(issue.fields.updated).toISOString(),
      synced_at: syncedAt,
    },
    body: existing ? undefined : settings.bodyTemplate.replace(/\{\{url\}\}/g, issue.url),
  };
}
