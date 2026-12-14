import { JIRA_FOLDER } from "./jira-notes";
import { BASE_BOARD_VIEW_TYPE, type PluginSettings } from "./types";

export function taskBase(settings: PluginSettings) {
  const { issueFolder, statusProperty, columns, boardViewType, categoryValue } = settings;
  const github = [
    `file.folder == ${JSON.stringify(issueFolder)}`,
    `category.contains(${JSON.stringify(categoryValue)})`,
  ];
  const board = {
    type: boardViewType,
    name: "Task Board",
    groupBy: { property: statusProperty, direction: "ASC" },
    order: ["formula.source", "formula.ticket", "formula.progress", "jira_url", "issue_updated_at"],
    sort: [{ property: "file.name", direction: "ASC" }],
    boardColumns: columns,
    columnColors: {
      Backlog: "#6e7681",
      "In Progress": "#1f6feb",
      "Help Test": "#d29922",
      "In Review": "#db6d28",
      Done: "#238636",
      "Take Notes": "#1b7c83",
      Drop: "#6e7681",
    },
    // Jira notes use their key as the filename; GitHub notes already use the title.
    cardTitleProperty: "jira_summary",
    hideEmptyGroups: false,
    cardOpenBehavior: "active",
  };
  return {
    filters: { or: [
      { and: github },
      { and: [`file.folder == "${JIRA_FOLDER}"`, "jira_on_board == true"] },
    ] },
    formulas: {
      source: 'if(jira_key, "Jira", if(github_url, "GitHub", "Local"))',
      ticket: 'if(jira_key, jira_key, if(note.number, "#" + note.number, ""))',
      task: 'file.asLink(if(jira_summary, jira_summary, file.name))',
      progress: 'if(sub_issues_mine, sub_issues_mine_done + "/" + sub_issues_mine, "")',
      progress_all: 'if(sub_issues_total, sub_issues_closed + "/" + sub_issues_total, "")',
    },
    properties: {
      [statusProperty]: { displayName: "Status" },
      "formula.task": { displayName: "Task" },
      "formula.source": { displayName: "Source" },
      "formula.ticket": { displayName: "Issue" },
      "formula.progress": { displayName: "Mine" },
      "formula.progress_all": { displayName: "All" },
      github_state: { displayName: "GitHub state" },
      jira_status: { displayName: "Jira status" },
      jira_url: { displayName: "Open in Jira" },
      issue_updated_at: { displayName: "Last updated" },
      repo: { displayName: "Repository" },
    },
    views: [
      board,
      ...["GitHub", "Jira"].map((name) => ({
        ...board,
        name,
        filters: { and: [`formula.source == "${name}"`] },
      })),
      {
        type: "table",
        name: "Epics",
        filters: { and: [...github, "sub_issues_total"] },
        order: ["file.name", statusProperty, "formula.progress", "formula.progress_all", "repo"],
      },
      {
        type: "table",
        name: "All Tasks",
        order: ["formula.task", "formula.source", "formula.ticket", statusProperty, "github_state", "jira_status", "repo", "issue_updated_at"],
        sort: [{ property: statusProperty, direction: "ASC" }, { property: "file.name", direction: "ASC" }],
      },
    ],
  };
}

export function prReviewBase({ prFolder }: PluginSettings) {
  return {
    filters: { and: [`file.folder == ${JSON.stringify(prFolder)}`, 'review_status != "ignored"'] },
    formulas: { pull_request: 'if(note.number, "#" + note.number, "")' },
    properties: {
      repo: { displayName: "Repository" },
      "formula.pull_request": { displayName: "PR" },
    },
    views: [
      {
        type: BASE_BOARD_VIEW_TYPE,
        name: "PR Review Board",
        groupBy: { property: "review_status", direction: "ASC" },
        order: ["repo", "formula.pull_request"],
        boardColumns: ["open", "In Progress", "merged"],
        columnColors: {
          open: "#238636",
          "In Progress": "#d29922",
          merged: "#8957e5",
        },
        cardTitleProperty: "title",
        hideEmptyGroups: false,
        cardOpenBehavior: "active",
        sort: [{ property: "number", direction: "DESC" }],
      },
    ],
  };
}
