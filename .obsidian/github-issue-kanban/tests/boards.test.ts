import assert from "node:assert/strict";
import test from "node:test";
import { prReviewBase, taskBase } from "../src/boards";
import { DEFAULT_SETTINGS } from "../src/types";

test("the Task Board and All Tasks include GitHub tasks and on-board Jira issues only", () => {
  const base = taskBase({ ...DEFAULT_SETTINGS, issueFolder: "Projects/GitHub", statusProperty: "local_status" });
  const github = ['file.folder == "Projects/GitHub"', 'category.contains("Task")'];
  assert.deepEqual(base.filters, { or: [
    { and: github },
    { and: ['file.folder == "Sources/Jira/Issues"', 'jira_on_board == true'] },
  ] });
  const [board, , , epics, all] = base.views;
  assert.equal(board.name, "Task Board");
  assert.equal(board.groupBy?.property, "local_status");
  assert.equal(board.cardTitleProperty, "jira_summary");
  assert.deepEqual(board.order, ["formula.source", "formula.ticket", "formula.progress", "jira_url", "issue_updated_at"]);
  assert.deepEqual(epics.filters, { and: [...github, "sub_issues_total"] });
  assert.equal(all.name, "All Tasks");
  assert.equal(all.type, "table");
  assert.ok(all.order?.includes("formula.ticket"));
});

test("shows the source issue's update time without changing the Task Board or All Tasks sort", () => {
  const { properties, views: [board, , , epics, all] } = taskBase(DEFAULT_SETTINGS);
  assert.equal(properties.issue_updated_at?.displayName, "Last updated");
  assert.ok(all.order?.includes("issue_updated_at"));
  assert.ok(!epics.order?.includes("issue_updated_at"));
  assert.deepEqual(board.sort, [{ property: "file.name", direction: "ASC" }]);
  assert.deepEqual(all.sort, [{ property: "status", direction: "ASC" }, { property: "file.name", direction: "ASC" }]);
});

test("GitHub and Jira views filter by source while retaining the combined board layout", () => {
  const { views: [board, github, jira] } = taskBase({
    ...DEFAULT_SETTINGS, columns: ["Backlog", "Review"], statusProperty: "local_status",
  });
  assert.deepEqual([board.name, github.name, jira.name], ["Task Board", "GitHub", "Jira"]);
  for (const [view, source] of [[github, "GitHub"], [jira, "Jira"]] as const) {
    const { filters, name, ...layout } = view;
    const { name: _, ...expected } = board;
    assert.deepEqual(filters, { and: [`formula.source == "${source}"`] });
    assert.deepEqual(layout, expected);
  }
});

test("the separate PR Review Board uses PR metadata and local review status", () => {
  const base = prReviewBase({ ...DEFAULT_SETTINGS, prFolder: "Projects/PRs" });
  assert.deepEqual(base.filters, { and: ['file.folder == "Projects/PRs"', 'review_status != "ignored"'] });
  const [board] = base.views;
  assert.equal(board.name, "PR Review Board");
  assert.equal(board.groupBy.property, "review_status");
  assert.equal(board.cardTitleProperty, "title");
  assert.deepEqual(board.order, ["repo", "formula.pull_request"]);
});
