import { App, getFrontMatterInfo, parseYaml, requestUrl, stringifyYaml } from "obsidian";
import { fetchJiraIssues, parseJiraBoard } from "./jira-api";
import { JIRA_FOLDER, jiraNoteUpdate, planJiraSync, updateJiraBody } from "./jira-notes";
import type { PluginSettings } from "./types";

export function jiraSecretId(boardUrl: string): string {
  const origin = new URL(parseJiraBoard(boardUrl).base).origin;
  return "jira-pat-" + Array.from(origin, (c) => c.charCodeAt(0).toString(16)).join("");
}

export async function syncJira(app: App, settings: PluginSettings, token: string): Promise<number> {
  const issues = await fetchJiraIssues(settings.jiraBoardUrl, token, requestUrl);
  const { vault, metadataCache, fileManager } = app;
  const files = new Map(vault.getMarkdownFiles()
    .filter((file) => file.parent?.path === JIRA_FOLDER)
    .map((file) => [file.path, file]));
  const notes = [...files.values()].map((file) => ({
    path: file.path,
    frontmatter: metadataCache.getFileCache(file)?.frontmatter,
  }));
  const { updates, inactive } = planJiraSync(issues, notes);
  const now = new Date().toISOString();
  if (updates.length && !vault.getAbstractFileByPath(JIRA_FOLDER)) await vault.createFolder(JIRA_FOLDER);

  for (const { issue, path } of updates) {
    const existing = path ? files.get(path) : undefined;
    if (existing) {
      await vault.process(existing, (content) => {
        const info = getFrontMatterInfo(content);
        const fm = info.exists ? parseYaml(info.frontmatter) : null;
        if (fm?.jira_url !== issue.url) throw new Error(`Jira link changed in ${existing.path}. Sync again.`);
        const { frontmatter } = jiraNoteUpdate(issue, settings, now, fm);
        const body = updateJiraBody(issue, content.slice(info.contentStart));
        return `---\n${stringifyYaml(frontmatter).trimEnd()}\n---\n${body}`;
      });
    } else {
      const path = `${JIRA_FOLDER}/${issue.key}.md`;
      if (vault.getAbstractFileByPath(path)) throw new Error(`Cannot create ${path}: a note already uses that path.`);
      const { frontmatter, body } = jiraNoteUpdate(issue, settings, now);
      await vault.create(path, `---\n${stringifyYaml(frontmatter).trimEnd()}\n---\n${updateJiraBody(issue, body ?? "")}`);
    }
  }
  for (const { path, url } of inactive) {
    const file = files.get(path);
    if (!file) continue;
    await fileManager.processFrontMatter(file, (fm) => {
      if (fm.jira_url === url) fm.jira_on_board = false;
    });
  }

  return issues.length;
}
