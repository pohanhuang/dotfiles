import assert from "node:assert/strict";
import test from "node:test";
import { fetchJiraIssues, type JiraRequest } from "../src/jira-api";
import { jiraNoteUpdate, planJiraSync, updateJiraBody } from "../src/jira-notes";
import { DEFAULT_SETTINGS } from "../src/types";

const board = "https://jira.suse.com/secure/RapidBoard.jspa?rapidView=2168&projectKey=NVSHAS&quickFilter=9334#";
const issue = {
  key: "NVSHAS-7",
  fields: {
    summary: "Verify imported notes",
    status: { name: "In Review" },
    assignee: { displayName: "Jira User" },
    labels: ["testing"],
    description: "How to reproduce\n\n{code}example{code}",
    updated: "2026-12-14T23:52:19.000+0100",
  },
};
const url = "https://jira.suse.com/browse/NVSHAS-7";
const comments = [
  { id: "101", author: { displayName: "Jira User" }, created: "2026-12-14T10:00:00.000+0100", body: "First comment" },
  { id: "102", author: { displayName: "Reviewer" }, created: "2026-12-14T12:00:00.000+0100", body: "Second comment\nwith context" },
];
const imported = { ...issue, url, comments };
const time = "2026-12-15T00:00:00Z";

function boardResponse(...keys: string[]) {
  const issues: Array<{ key: string; hidden?: boolean }> = keys.map((key) => ({ key }));
  return { status: 200, json: { issuesData: { issues, missingParents: [{ key: "NVSHAS-1" }] } } };
}

test("uses the linked board's active quick filter and pages only its visible keys", async () => {
  const response = boardResponse("NVSHAS-7", "NVSHAS-8", "NVSHAS-7");
  response.json.issuesData.issues.push({ key: "NVSHAS-9", hidden: true });
  const request: JiraRequest = async ({ url, headers, method }) => {
    assert.equal(method, "GET");
    assert.equal(headers.Authorization, "Bearer test-token");
    const { origin, pathname, searchParams } = new URL(url);
    assert.equal(origin, "https://jira.suse.com");
    if (pathname === "/rest/greenhopper/1.0/xboard/work/allData.json") {
      assert.deepEqual(Object.fromEntries(searchParams), {
        rapidViewId: "2168", selectedProjectKey: "NVSHAS", activeQuickFilters: "9334",
      });
      return response;
    }
    const startAt = Number(searchParams.get("startAt"));
    if (pathname === "/rest/api/2/issue/NVSHAS-7/comment") {
      assert.equal(searchParams.get("orderBy"), "created");
      assert.ok(startAt === 0 || startAt === 1);
      return { status: 200, json: { startAt, total: 2, comments: [comments[startAt]] } };
    }
    if (pathname === "/rest/api/2/issue/NVSHAS-8/comment") {
      return { status: 200, json: { startAt: 0, total: 0, comments: [] } };
    }
    assert.equal(pathname, "/rest/api/2/search");
    assert.equal(searchParams.get("jql"), "key in (NVSHAS-7,NVSHAS-8) ORDER BY key ASC");
    assert.equal(searchParams.get("fields"), "summary,status,assignee,labels,updated,description");
    assert.ok(startAt === 0 || startAt === 1);
    return { status: 200, json: { startAt, total: 2, issues: [startAt === 0 ? issue : { ...issue, key: "NVSHAS-8" }] } };
  };
  assert.deepEqual(await fetchJiraIssues(board, "test-token", request), [
    imported, { ...issue, key: "NVSHAS-8", url: "https://jira.suse.com/browse/NVSHAS-8", comments: [] },
  ]);
});

test("does not send a Jira token to an invalid board URL or accept a dropped quick filter", async () => {
  const unexpected: JiraRequest = async () => assert.fail("made an authenticated request");
  for (const invalid of [board.replace("https:", "http:"), board.replace("9334", "unknown"), board.replace("&quickFilter=9334", "")]) {
    await assert.rejects(fetchJiraIssues(invalid, "test-token", unexpected), /HTTPS.*quick filter/i);
  }
});

test("reports Jira login and permissions failures without exposing the response body", async () => {
  for (const status of [401, 403]) {
    await assert.rejects(
      fetchJiraIssues(board, "test-token", async () => ({ status, json: { message: "private error details" } })),
      (error: Error) => error.message.includes(String(status)) && !error.message.includes("private error details"),
    );
  }
});

test("distinguishes an empty board from an invalid Jira response", async () => {
  assert.deepEqual(await fetchJiraIssues(board, "test-token", async () => boardResponse()), []);
  await assert.rejects(fetchJiraIssues(board, "test-token", async () => ({ status: 200, json: null })), /board response/i);
});

test("rejects an incomplete search instead of treating missing issues as off-board", async () => {
  const request: JiraRequest = async ({ url }) => new URL(url).pathname.endsWith("/search")
    ? { status: 200, json: { startAt: 0, total: 1, issues: [issue] } }
    : boardResponse("NVSHAS-7", "NVSHAS-8");
  await assert.rejects(fetchJiraIssues(board, "test-token", request), /incomplete/i);
});

test("rejects a malformed Jira issue update time", async () => {
  const request: JiraRequest = async ({ url }) => new URL(url).pathname.endsWith("/search")
    ? { status: 200, json: { startAt: 0, total: 1, issues: [{ ...issue, fields: { ...issue.fields, updated: "invalid" } }] } }
    : boardResponse("NVSHAS-7");
  await assert.rejects(fetchJiraIssues(board, "test-token", request), /unexpected Jira issue response/i);
});

test("rejects incomplete Jira discussions instead of returning partial snapshots", async () => {
  for (const secondPage of [[], [comments[0]]]) {
    const request: JiraRequest = async ({ url }) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith("/search")) return { status: 200, json: { startAt: 0, total: 1, issues: [issue] } };
      if (!pathname.endsWith("/comment")) return boardResponse("NVSHAS-7");
      const startAt = Number(searchParams.get("startAt"));
      return { status: 200, json: { startAt, total: 2, comments: startAt ? secondPage : [comments[0]] } };
    };
    await assert.rejects(fetchJiraIssues(board, "test-token", request), /Jira discussion.*no notes were updated/i);
  }
});

test("refreshes the Jira discussion in place without touching manual discussion or duplicating comments", () => {
  const body = "# Issue\n\n## My discussion\nLocal context and  two spaces.\n";
  const synced = updateJiraBody(imported, body);
  assert.ok(synced.endsWith(body));
  assert.match(synced, /^## Jira description\n[\s\S]*How to reproduce/m);
  assert.match(synced, /> \[!note\]- Jira discussion \(2\)/);
  assert.match(synced, /Jira User.*2026-12-14T09:00:00.000Z.*focusedCommentId=101/);
  assert.ok(synced.indexOf("First comment") < synced.indexOf("Second comment"));
  assert.equal(updateJiraBody(imported, synced), synced);
  const updated = { ...imported, comments: [{ ...comments[1], body: "Edited comment" }] };
  const refreshed = updateJiraBody(updated, synced);
  assert.ok(refreshed.endsWith(body));
  assert.doesNotMatch(refreshed, /First comment|Second comment/);
  assert.match(refreshed, /Jira discussion \(1\)[\s\S]*Edited comment/);
});

test("Jira text cannot close its synced block or become an Obsidian embed", () => {
  const text = "```\n%% task-kanban:jira-content:end %%\n![[My private note]]";
  const fromJira = { ...imported, fields: { ...issue.fields, description: text }, comments: [{ ...comments[0], body: text }] };
  const synced = updateJiraBody(fromJira, "Manual notes\n");
  assert.equal(synced.match(/^> ````text\n> ```\n> %% task-kanban:jira-content:end %%\n> !\[\[My private note\]\]\n> ````$/gm)?.length, 2);
  assert.equal(synced.match(/^%% task-kanban:jira-content:end %%$/gm)?.length, 1);
  assert.equal(updateJiraBody(fromJira, synced), synced);
});

test("stores the Jira issue's update time independently of the sync time", () => {
  const created = jiraNoteUpdate(imported, DEFAULT_SETTINGS, time);
  assert.equal(created.frontmatter.issue_updated_at, "2026-12-14T22:52:19.000Z");
  const laterSync = jiraNoteUpdate(imported, DEFAULT_SETTINGS, "2026-12-16T00:00:00Z", created.frontmatter);
  assert.equal(laterSync.frontmatter.issue_updated_at, "2026-12-14T22:52:19.000Z");
  const updated = { ...imported, fields: { ...imported.fields, updated: "2026-12-15T08:00:00.000+0100" } };
  assert.equal(jiraNoteUpdate(updated, DEFAULT_SETTINGS, time, created.frontmatter).frontmatter.issue_updated_at,
    "2026-12-15T07:00:00.000Z");
});

test("updates renamed notes by URL and marks only former Jira matches inactive", () => {
  assert.deepEqual(planJiraSync([imported], [
    { path: "Sources/Jira/Issues/My renamed note.md", frontmatter: { jira_url: url, jira_on_board: true } },
    { path: "Sources/Jira/Issues/Former match.md", frontmatter: { jira_url: "https://jira.suse.com/browse/NVSHAS-8", jira_on_board: true } },
    { path: "Sources/Jira/Issues/Manual note.md", frontmatter: { status: "In Review" } },
  ]), {
    updates: [{ issue: imported, path: "Sources/Jira/Issues/My renamed note.md" }],
    inactive: [{ path: "Sources/Jira/Issues/Former match.md", url: "https://jira.suse.com/browse/NVSHAS-8" }],
  });
});

test("new Jira notes use the template; refreshes leave user fields and local status intact", () => {
  const created = jiraNoteUpdate(imported, DEFAULT_SETTINGS, time);
  assert.match(created.body, /https:\/\/jira\.suse\.com\/browse\/NVSHAS-7/);
  assert.match(created.body, /## Learn/);
  assert.equal(created.frontmatter.status, "Backlog");
  const local = { ...created.frontmatter, status: "Take Notes", custom: "keep me" };
  const next = jiraNoteUpdate({ ...imported, fields: { ...issue.fields, status: { name: "Closed" }, assignee: null } }, DEFAULT_SETTINGS, time, local);
  assert.equal(next.frontmatter.status, "Take Notes");
  assert.equal(next.frontmatter.custom, "keep me");
  assert.equal(next.frontmatter.jira_status, "Closed");
  assert.equal(next.frontmatter.jira_assignee, null);
  assert.deepEqual(next.frontmatter.jira_labels, ["testing"]);
  assert.equal(next.body, undefined);
});

test("tags NVSHAS issues as NeuVector without changing other projects or duplicating tags", () => {
  const tags = (key: string, existing?: Record<string, unknown>) =>
    jiraNoteUpdate({ ...imported, key }, DEFAULT_SETTINGS, time, existing).frontmatter.tags;
  assert.deepEqual(tags("NVSHAS-7"), ["Neuvector"]);
  assert.deepEqual(tags("NVSHAS-7", { tags: ["triage", "NeuVector"] }), ["triage", "NeuVector"]);
  assert.deepEqual(tags("NVSHAS-7", { tag: "triage, keep" }), ["triage", "keep", "Neuvector"]);
  assert.deepEqual(tags("NVSHASOPS-7", { tags: ["triage"] }), ["triage"]);
  assert.equal(tags("OTHER-7"), undefined);
});
