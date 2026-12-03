import assert from "node:assert/strict";
import test from "node:test";
import { layoutMoves } from "../src/layout";
import {
  excerpt,
  prPreview,
  parsePullRequestUrls,
  renderRelatedPullRequests,
  replaceManagedBlock,
} from "../src/pr-relations";

test("deduplicates GitHub PR URLs", () => {
  assert.deepEqual(
    parsePullRequestUrls("https://github.com/a/b/pull/3 and https://github.com/a/b/pull/3"),
    ["https://github.com/a/b/pull/3"]
  );
});

test("uses first non-empty description paragraph and caps it", () => {
  assert.equal(excerpt("\n\nFirst paragraph.\n\nSecond."), "First paragraph.");
  assert.equal(excerpt("x".repeat(281)), `${"x".repeat(279)}…`);
});

test("replaces only its marked block", () => {
  const original = "## Learn\n- keep\n";
  const once = replaceManagedBlock(original, "related-prs", "content");
  assert.equal(replaceManagedBlock(once, "related-prs", "content"), once);
  assert.match(once, /## Learn\n- keep/);
  assert.equal(replaceManagedBlock(once, "related-prs", null), original);
});

test("places managed blocks before Learn in a stable order", () => {
  const body = "# Issue\n- link\n\n## Learn\n- keep\n\n# Todo\n- [ ]\n";
  const related = replaceManagedBlock(body, "related-prs", "RELATED");
  const withParent = replaceManagedBlock(related, "parent", "PARENT");
  const updated = replaceManagedBlock(withParent, "sub-issues", "CHILDREN");
  assert.ok(updated.indexOf("PARENT") < updated.indexOf("RELATED"));
  assert.ok(updated.indexOf("RELATED") < updated.indexOf("CHILDREN"));
  assert.ok(updated.indexOf("CHILDREN") < updated.indexOf("## Learn"));
  assert.match(updated, /%% github-issue-kanban:parent:start %%/);
  assert.doesNotMatch(updated, /<!-- github-issue-kanban/);
  assert.match(updated, /# Todo\n- \[ \]/);
});

test("extracts Problem and Solution from a GitHub PR body", () => {
  assert.deepEqual(
    prPreview("<!-- template -->\n\n## Problem:\nProvide resource footprint\n\n## Solution:\nAdd the resource-footprint test suite."),
    { problem: "Provide resource footprint", solution: "Add the resource-footprint test suite." }
  );
});

test("merges timeline and manually pasted PR URLs", () => {
  const urls = new Set([
    "https://github.com/a/b/pull/3",
    ...parsePullRequestUrls("Manual: https://github.com/c/d/pull/4"),
  ]);
  assert.deepEqual([...urls], ["https://github.com/a/b/pull/3", "https://github.com/c/d/pull/4"]);
});

test("maps only agreed vault folders", () => {
  assert.deepEqual(layoutMoves(), [
    ["Tasks", "Archive/Manual Tasks"],
    ["Issues", "Sources/GitHub/Issues"],
    ["Knowledge", "Notes/Knowledge"],
    ["Harvester", "Notes/Harvester"],
    ["NV", "Notes/NeuVector"],
  ]);
  assert.equal(layoutMoves().flat().includes("Career"), false);
  assert.equal(layoutMoves().flat().includes("Diary"), false);
  assert.equal(layoutMoves().flat().includes("Bases"), false);
  assert.equal(layoutMoves().flat().includes("Templates"), false);
});

test("renders a clickable local note and GitHub link", () => {
  const output = renderRelatedPullRequests([
    {
      localPath: "Sources/GitHub/Pull Requests/a-b-3",
      number: 3,
      title: "Fix",
      state: "merged",
      author: "alice",
      repo: "a/b",
      mergedAt: "2026-09-29T00:00:00Z",
      githubUrl: "https://github.com/a/b/pull/3",
      description: "First paragraph.",
      approvedReviews: 1,
      changesRequested: 0,
      reviewComments: 2,
    },
  ]);
  assert.match(output ?? "", /\[\[Sources\/GitHub\/Pull Requests\/a-b-3\|#3 Fix\]\]/);
  assert.match(output ?? "", /\[GitHub ↗\]\(https:\/\/github\.com\/a\/b\/pull\/3\)/);
});
