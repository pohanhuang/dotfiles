type RequestOptions = {
  url: string;
  method: "GET";
  headers: Record<string, string>;
  throw: false;
};

export type JiraRequest = (options: RequestOptions) => Promise<{ status: number; json: unknown }>;

type JiraIssueResult = {
  key: string;
  fields: {
    summary: string;
    status: { name: string };
    assignee: { displayName: string } | null;
    labels: string[];
    updated: string;
    description: string | null;
  };
};

type JiraComment = {
  id: string;
  author?: { displayName: string } | null;
  created: string;
  body: string;
};

export type JiraIssue = JiraIssueResult & { url: string; comments: JiraComment[] };

const issueKey = /^[A-Z][A-Z0-9_]*-\d+$/;

export function parseJiraBoard(value: string) {
  const invalid = () => new Error("Enter an HTTPS Jira RapidBoard URL with a board ID and quick filter ID.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid();
  }
  const basePath = url.pathname.match(/^(.*)\/secure\/RapidBoard\.jspa$/)?.[1];
  const boardId = url.searchParams.get("rapidView");
  const filterId = url.searchParams.get("quickFilter");
  if (url.protocol !== "https:" || url.username || url.password || basePath === undefined ||
      !boardId || !/^[1-9]\d*$/.test(boardId) || !filterId || !/^[1-9]\d*$/.test(filterId)) {
    throw invalid();
  }
  return { base: `${url.origin}${basePath}`, boardId, filterId, project: url.searchParams.get("projectKey") };
}

export async function fetchJiraIssues(boardUrl: string, token: string, request: JiraRequest): Promise<JiraIssue[]> {
  const { base, boardId, filterId, project } = parseJiraBoard(boardUrl);
  async function get(path: string, query: URLSearchParams) {
    let response: Awaited<ReturnType<JiraRequest>>;
    try {
      response = await request({
        url: `${base}${path}?${query}`,
        method: "GET",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        throw: false,
      });
    } catch {
      throw new Error("Could not reach Jira. Check your network or VPN and the board URL.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Jira HTTP ${response.status}: check your personal access token and board permissions.`);
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Jira HTTP ${response.status}: check that the board is accessible.`);
    }
    try {
      return response.json;
    } catch {
      throw new Error("Jira did not return JSON. Check your personal access token and board access.");
    }
  }

  async function fetchComments(key: string) {
    const comments: JiraComment[] = [];
    const ids = new Set<string>();
    let total: number | undefined;
    while (total === undefined || comments.length < total) {
      const startAt = comments.length;
      const page = await get(`/rest/api/2/issue/${key}/comment`, new URLSearchParams({
        startAt: String(startAt), maxResults: "50", orderBy: "created",
      })) as { startAt: number; total: number; comments: JiraComment[] } | null;
      const incomplete = () => new Error(`Incomplete Jira discussion for ${key}; no notes were updated. Try syncing again.`);
      if (page?.startAt !== startAt || !Number.isSafeInteger(page.total) ||
          (total !== undefined && page.total !== total) || !Array.isArray(page.comments) ||
          startAt + page.comments.length > page.total || (!page.comments.length && startAt < page.total)) {
        throw incomplete();
      }
      total = page.total;
      for (const comment of page.comments) {
        if (typeof comment?.id !== "string" || !/^\d+$/.test(comment.id) || ids.has(comment.id) ||
            typeof comment.body !== "string" || typeof comment.created !== "string" ||
            !Number.isFinite(Date.parse(comment.created))) throw incomplete();
        ids.add(comment.id);
        comments.push(comment);
      }
    }
    return comments.sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
  }

  // Data Center's board UI applies quick filters here; the public Agile issues endpoint does not take a quick-filter ID.
  const params = new URLSearchParams({ rapidViewId: boardId, activeQuickFilters: filterId });
  if (project) params.set("selectedProjectKey", project);
  const board = await get("/rest/greenhopper/1.0/xboard/work/allData.json", params) as {
    issuesData?: { issues?: Array<{ key: string; hidden?: boolean }> };
  } | null;
  const rows = board?.issuesData?.issues;
  if (!Array.isArray(rows) || rows.some((row) => !row || typeof row.key !== "string" || !issueKey.test(row.key))) {
    throw new Error("Unexpected Jira board response; no notes were updated.");
  }
  const keys = [...new Set(rows.filter((row) => !row.hidden).map((row) => row.key))];
  const results: JiraIssueResult[] = [];
  for (let i = 0; i < keys.length; i += 50) {
    const batch = keys.slice(i, i + 50);
    const remaining = new Set(batch);
    for (let startAt = 0; remaining.size; ) {
      const page = await get("/rest/api/2/search", new URLSearchParams({
        jql: `key in (${batch.join(",")}) ORDER BY key ASC`,
        fields: "summary,status,assignee,labels,updated,description",
        startAt: String(startAt),
        maxResults: "50",
      })) as { startAt: number; total: number; issues: JiraIssueResult[] } | null;
      if (page?.startAt !== startAt || page.total !== batch.length || !Array.isArray(page.issues) || !page.issues.length) {
        throw new Error("Incomplete Jira issue search; no notes were updated. Try syncing again.");
      }
      for (const issue of page.issues) {
        if (!issue || !remaining.delete(issue.key) || typeof issue.fields?.summary !== "string" ||
            typeof issue.fields.status?.name !== "string" || !Array.isArray(issue.fields.labels) ||
            !issue.fields.labels.every((label) => typeof label === "string") ||
            typeof issue.fields.updated !== "string" || !Number.isFinite(Date.parse(issue.fields.updated)) ||
            (issue.fields.description !== null && typeof issue.fields.description !== "string") ||
            (issue.fields.assignee !== null && typeof issue.fields.assignee?.displayName !== "string")) {
          throw new Error("Unexpected Jira issue response; no notes were updated.");
        }
        results.push(issue);
      }
      startAt += page.issues.length;
    }
  }
  const issues: JiraIssue[] = [];
  for (const issue of results) {
    issues.push({ ...issue, url: `${base}/browse/${issue.key}`, comments: await fetchComments(issue.key) });
  }
  return issues;
}
