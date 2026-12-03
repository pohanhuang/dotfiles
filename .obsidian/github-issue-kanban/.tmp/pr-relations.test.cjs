var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// tests/pr-relations.test.ts
var import_strict = __toESM(require("node:assert/strict"));
var import_node_test = __toESM(require("node:test"));

// src/layout.ts
var layoutMoves = () => [
  ["Tasks", "Archive/Manual Tasks"],
  ["Issues", "Sources/GitHub/Issues"],
  ["Knowledge", "Notes/Knowledge"],
  ["Harvester", "Notes/Harvester"],
  ["NV", "Notes/NeuVector"]
];

// src/pr-relations.ts
var PR_URL = /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/g;
var BLOCK_ORDER = ["parent", "related-prs", "sub-issues"];
function parsePullRequestUrls(text) {
  const urls = /* @__PURE__ */ new Set();
  for (const match of text.matchAll(PR_URL)) {
    urls.add(`https://github.com/${match[1]}/${match[2]}/pull/${match[3]}`);
  }
  return [...urls];
}
function withoutHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, "");
}
function excerpt(description, maxLength = 280) {
  const first = withoutHtmlComments(description ?? "").split(/\n\s*\n/).map((paragraph) => paragraph.replace(/\s+/g, " ").trim()).find(Boolean);
  if (!first)
    return "";
  return first.length > maxLength ? `${first.slice(0, maxLength - 1)}\u2026` : first;
}
function section(body, title) {
  const lines = withoutHtmlComments(body).split("\n");
  const start = lines.findIndex((line) => new RegExp(`^#{1,6}\\s*${title}\\s*:?\\s*$`, "i").test(line));
  if (start < 0)
    return "";
  const afterHeading = lines.slice(start + 1);
  const nextHeading = afterHeading.findIndex((line) => /^#{1,6}\s/.test(line));
  const content = (nextHeading < 0 ? afterHeading : afterHeading.slice(0, nextHeading)).join("\n").trim();
  return excerpt(content);
}
function prPreview(description) {
  const body = description ?? "";
  const problem = section(body, "Problem");
  const solution = section(body, "Solution");
  if (problem || solution)
    return { ...problem ? { problem } : {}, ...solution ? { solution } : {} };
  const summary = excerpt(body);
  return summary ? { summary } : {};
}
function blockPattern(name) {
  const htmlStart = `<!-- github-issue-kanban:${name}:start -->`;
  const htmlEnd = `<!-- github-issue-kanban:${name}:end -->`;
  const commentStart = `%% github-issue-kanban:${name}:start %%`;
  const commentEnd = `%% github-issue-kanban:${name}:end %%`;
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?:${escape(htmlStart)}|${escape(commentStart)})\\n?([\\s\\S]*?)(?:${escape(htmlEnd)}|${escape(commentEnd)})\\n?`,
    "g"
  );
}
function renderBlock(name, content) {
  return `%% github-issue-kanban:${name}:start %%
${content.trim()}
%% github-issue-kanban:${name}:end %%`;
}
function replaceManagedBlock(body, name, content) {
  const blocks = /* @__PURE__ */ new Map();
  let clean = body;
  for (const blockName of BLOCK_ORDER) {
    clean = clean.replace(blockPattern(blockName), (_, existing) => {
      blocks.set(blockName, existing.trim());
      return "";
    });
  }
  if (content)
    blocks.set(name, content.trim());
  else
    blocks.delete(name);
  const managed = BLOCK_ORDER.filter((blockName) => blocks.has(blockName)).map((blockName) => renderBlock(blockName, blocks.get(blockName) ?? ""));
  const anchor = clean.search(/^## Learn\b/m);
  const before = anchor < 0 ? clean : clean.slice(0, anchor);
  const after = anchor < 0 ? "" : clean.slice(anchor);
  return [before.trimEnd(), ...managed, after.trim()].filter(Boolean).join("\n\n") + "\n";
}
function date(value) {
  return value ? value.slice(0, 10) : null;
}
function renderRelatedPullRequests(entries) {
  if (entries.length === 0)
    return null;
  const lines = entries.map((pr) => {
    const when = date(pr.mergedAt);
    const details = [pr.state, `@${pr.author}`, `\`${pr.repo}\``, ...when ? [when] : [], `[GitHub \u2197](${pr.githubUrl})`].join(" \xB7 ");
    const preview = prPreview(pr.description);
    const reviewSummary = [
      ...pr.approvedReviews ? [`${pr.approvedReviews} approved`] : [],
      ...pr.changesRequested ? [`${pr.changesRequested} changes requested`] : [],
      `${pr.reviewComments} review comments`
    ].join(" \xB7 ");
    return [
      `> ### [[${pr.localPath}|#${pr.number} ${pr.title}]]`,
      `> ${details}`,
      ...preview.problem ? [">", `> **Problem** \u2014 ${preview.problem}`] : [],
      ...preview.solution ? [`> **Solution** \u2014 ${preview.solution}`] : [],
      ...preview.summary ? [">", `> ${preview.summary}`] : [],
      ">",
      `> **Reviews** \xB7 ${reviewSummary}`
    ].join("\n");
  });
  return [`> [!summary]- Related pull requests (${entries.length})`, ...lines].join("\n\n");
}

// tests/pr-relations.test.ts
(0, import_node_test.default)("deduplicates GitHub PR URLs", () => {
  import_strict.default.deepEqual(
    parsePullRequestUrls("https://github.com/a/b/pull/3 and https://github.com/a/b/pull/3"),
    ["https://github.com/a/b/pull/3"]
  );
});
(0, import_node_test.default)("uses first non-empty description paragraph and caps it", () => {
  import_strict.default.equal(excerpt("\n\nFirst paragraph.\n\nSecond."), "First paragraph.");
  import_strict.default.equal(excerpt("x".repeat(281)), `${"x".repeat(279)}\u2026`);
});
(0, import_node_test.default)("replaces only its marked block", () => {
  const original = "## Learn\n- keep\n";
  const once = replaceManagedBlock(original, "related-prs", "content");
  import_strict.default.equal(replaceManagedBlock(once, "related-prs", "content"), once);
  import_strict.default.match(once, /## Learn\n- keep/);
  import_strict.default.equal(replaceManagedBlock(once, "related-prs", null), original);
});
(0, import_node_test.default)("places managed blocks before Learn in a stable order", () => {
  const body = "# Issue\n- link\n\n## Learn\n- keep\n\n# Todo\n- [ ]\n";
  const related = replaceManagedBlock(body, "related-prs", "RELATED");
  const withParent = replaceManagedBlock(related, "parent", "PARENT");
  const updated = replaceManagedBlock(withParent, "sub-issues", "CHILDREN");
  import_strict.default.ok(updated.indexOf("PARENT") < updated.indexOf("RELATED"));
  import_strict.default.ok(updated.indexOf("RELATED") < updated.indexOf("CHILDREN"));
  import_strict.default.ok(updated.indexOf("CHILDREN") < updated.indexOf("## Learn"));
  import_strict.default.match(updated, /%% github-issue-kanban:parent:start %%/);
  import_strict.default.doesNotMatch(updated, /<!-- github-issue-kanban/);
  import_strict.default.match(updated, /# Todo\n- \[ \]/);
});
(0, import_node_test.default)("extracts Problem and Solution from a GitHub PR body", () => {
  import_strict.default.deepEqual(
    prPreview("<!-- template -->\n\n## Problem:\nProvide resource footprint\n\n## Solution:\nAdd the resource-footprint test suite."),
    { problem: "Provide resource footprint", solution: "Add the resource-footprint test suite." }
  );
});
(0, import_node_test.default)("merges timeline and manually pasted PR URLs", () => {
  const urls = /* @__PURE__ */ new Set([
    "https://github.com/a/b/pull/3",
    ...parsePullRequestUrls("Manual: https://github.com/c/d/pull/4")
  ]);
  import_strict.default.deepEqual([...urls], ["https://github.com/a/b/pull/3", "https://github.com/c/d/pull/4"]);
});
(0, import_node_test.default)("maps only agreed vault folders", () => {
  import_strict.default.deepEqual(layoutMoves(), [
    ["Tasks", "Archive/Manual Tasks"],
    ["Issues", "Sources/GitHub/Issues"],
    ["Knowledge", "Notes/Knowledge"],
    ["Harvester", "Notes/Harvester"],
    ["NV", "Notes/NeuVector"]
  ]);
  import_strict.default.equal(layoutMoves().flat().includes("Career"), false);
  import_strict.default.equal(layoutMoves().flat().includes("Diary"), false);
  import_strict.default.equal(layoutMoves().flat().includes("Bases"), false);
  import_strict.default.equal(layoutMoves().flat().includes("Templates"), false);
});
(0, import_node_test.default)("renders a clickable local note and GitHub link", () => {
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
      reviewComments: 2
    }
  ]);
  import_strict.default.match(output ?? "", /\[\[Sources\/GitHub\/Pull Requests\/a-b-3\|#3 Fix\]\]/);
  import_strict.default.match(output ?? "", /\[GitHub ↗\]\(https:\/\/github\.com\/a\/b\/pull\/3\)/);
});
