export interface PluginSettings {
  githubUsername: string;
  repositories: string[];
  jiraBoardUrl: string;
  issueFolder: string;
  prFolder: string;
  statusProperty: string;
  defaultStatus: string;
  columns: string[];
  categoryValue: string;
  bodyTemplate: string;
  basePath: string;
  prReviewBasePath: string;
  ignoredPRRepos: string[];
  boardViewType: string;
  doneStatus: string;
  skipClosedIssues: boolean;
  syncOnStartup: boolean;
  syncIntervalMinutes: number;
}

export const GITHUB_SECRET_ID = "task-kanban-github-pat";
export const BASE_BOARD_VIEW_TYPE = "base-board";

export const DEFAULT_BODY_TEMPLATE = `# Issue
- {{url}}

## Learn
- 

## Question
- 

# Todo
- [ ] 
`;

export const DEFAULT_SETTINGS: PluginSettings = {
  githubUsername: "",
  repositories: [],
  jiraBoardUrl: "https://jira.suse.com/secure/RapidBoard.jspa?rapidView=2168&projectKey=NVSHAS&quickFilter=9334",
  issueFolder: "Sources/GitHub/Issues",
  prFolder: "Sources/GitHub/Pull Requests",
  statusProperty: "status",
  defaultStatus: "Backlog",
  columns: ["Backlog", "In Progress", "Help Test", "In Review", "Done", "Take Notes", "Drop"],
  categoryValue: "Task",
  bodyTemplate: DEFAULT_BODY_TEMPLATE,
  basePath: "Bases/GitHub Issues.base",
  prReviewBasePath: "Bases/PR Review.base",
  ignoredPRRepos: [],
  boardViewType: BASE_BOARD_VIEW_TYPE,
  doneStatus: "Done",
  skipClosedIssues: true,
  syncOnStartup: true,
  syncIntervalMinutes: 0,
};

export function normalizeBoardViewType(value?: string): string {
  const type = value?.trim();
  return !type || type === "kanban" ? BASE_BOARD_VIEW_TYPE : type;
}

export function readSettings(data: (Partial<PluginSettings> & { githubToken?: unknown }) | null | undefined) {
  const { githubToken, ...saved } = data ?? {};
  const settings = { ...DEFAULT_SETTINGS, ...saved, boardViewType: normalizeBoardViewType(saved.boardViewType) };
  return { settings, removedLegacyToken: githubToken !== undefined };
}

/** Written only while the issue still has children of that kind; removed otherwise. */
export const MINE_KEYS = ["sub_issues_mine", "sub_issues_mine_done"] as const;
export const TOTAL_KEYS = ["sub_issues_total", "sub_issues_closed"] as const;

/** Kanbase and Base Board force a `note.` prefix onto cardTitleProperty, so the
 * progress has to be a literal frontmatter string rather than a Bases formula. */
export function boardTitle(title: string, done: number, total: number): string {
  return `[${done}/${total}] ${title.replace(/^\[EPIC\]\s*/i, "")}`;
}

export interface GitHubUser {
  login: string;
}

export interface GitHubLabel {
  name: string;
}

export interface GitHubIssue {
  number: number;
  title: string;
  state: string;
  html_url: string;
  assignees: GitHubUser[];
  labels: GitHubLabel[];
  body: string | null;
  updated_at: string;
  pull_request?: unknown;
  parent_issue_url?: string | null;
  sub_issues_summary?: {
    total: number;
    completed: number;
    percent_completed: number;
  };
}

export interface GitHubReview {
  user: GitHubUser | null;
  state: string;
  body: string | null;
  submitted_at: string | null;
  html_url: string;
}

export interface GitHubReviewComment {
  user: GitHubUser | null;
  body: string;
  path: string;
  line: number | null;
  original_line: number | null;
  html_url: string;
  created_at: string;
}

export interface GitHubPullRequest {
  number: number;
  title: string;
  state: string;
  merged_at: string | null;
  html_url: string;
  body: string | null;
  user: GitHubUser | null;
  labels: GitHubLabel[];
  created_at: string;
  updated_at: string;
  reviews: GitHubReview[];
  reviewComments: GitHubReviewComment[];
}
