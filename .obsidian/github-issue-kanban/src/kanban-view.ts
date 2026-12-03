import { ItemView, TFile, WorkspaceLeaf, normalizePath, setIcon } from "obsidian";
import { SyncManager } from "./sync";
import { PluginSettings } from "./types";

export const KANBAN_VIEW_TYPE = "github-issue-kanban";

interface Card {
  file: TFile;
  number: number;
  title: string;
  repo: string;
  state: string;
  labels: string[];
  status: string;
  githubUrl: string;
  parentUrl: string | null;
  mineTotal: number;
  mineDone: number;
  allTotal: number;
  allDone: number;
}

export class KanbanView extends ItemView {
  private dragged: Card | null = null;
  /** Focus trail, so nested epics can be drilled into and walked back out of. */
  private focusStack: string[] = [];

  constructor(
    leaf: WorkspaceLeaf,
    private settings: PluginSettings,
    private sync: SyncManager
  ) {
    super(leaf);
  }

  getViewType() { return KANBAN_VIEW_TYPE; }
  getDisplayText() { return "Issue Kanban"; }
  getIcon() { return "layout-dashboard"; }

  async onOpen() { await this.render(); }

  async render() {
    const all = this.loadCards();
    const container = this.containerEl.children[1] as HTMLElement;
    container.empty();
    container.addClass("gik-kanban");

    const trail: Card[] = [];
    for (const url of this.focusStack) {
      const card = all.find((c) => c.githubUrl === url);
      if (!card) break;
      trail.push(card);
    }
    this.focusStack = trail.map((c) => c.githubUrl);
    const focused = this.focusStack[this.focusStack.length - 1] ?? null;

    const visible = focused
      ? all.filter((c) => c.parentUrl === focused)
      : all.filter((c) => !c.parentUrl || !this.hasNote(all, c.parentUrl));

    if (trail.length > 0) this.renderBreadcrumb(container, trail);

    const board = container.createDiv({ cls: "gik-board" });
    for (const col of this.settings.columns) {
      this.renderColumn(board, col, visible.filter((c) => c.status === col));
    }
    const orphans = visible.filter((c) => !this.settings.columns.includes(c.status));
    if (orphans.length > 0) this.renderColumn(board, "Uncategorized", orphans);
  }

  /** Children whose epic has no note stay on the main board instead of disappearing. */
  private hasNote(all: Card[], url: string): boolean {
    return all.some((c) => c.githubUrl === url);
  }

  private renderBreadcrumb(container: HTMLElement, trail: Card[]) {
    const bar = container.createDiv({ cls: "gik-breadcrumb" });

    const back = bar.createEl("button", { cls: "gik-back" });
    setIcon(back, "arrow-left");
    back.createSpan({ text: "All issues" });
    back.addEventListener("click", () => {
      this.focusStack = [];
      this.render();
    });

    trail.forEach((card, i) => {
      bar.createSpan({ cls: "gik-crumb-sep", text: "/" });
      const last = i === trail.length - 1;
      const crumb = bar.createSpan({
        cls: last ? "gik-crumb-title" : "gik-crumb-link",
        text: card.title,
      });
      if (!last) {
        crumb.addEventListener("click", () => {
          this.focusStack = this.focusStack.slice(0, i + 1);
          this.render();
        });
      }
      if (last && card.mineTotal > 0) {
        bar.createSpan({
          cls: "gik-crumb-count",
          text: `${card.mineDone}/${card.mineTotal}`,
        });
      }
    });
  }

  private renderColumn(board: HTMLElement, name: string, cards: Card[]) {
    const col = board.createDiv({ cls: "gik-column" });
    col.createDiv({ cls: "gik-column-header", text: `${name} (${cards.length})` });

    const area = col.createDiv({ cls: "gik-card-area" });
    area.addEventListener("dragover", (e) => {
      e.preventDefault();
      area.addClass("gik-drag-over");
    });
    area.addEventListener("dragleave", () => area.removeClass("gik-drag-over"));
    area.addEventListener("drop", async (e) => {
      e.preventDefault();
      area.removeClass("gik-drag-over");
      if (!this.dragged) return;
      await this.sync.setStatus(this.dragged.file, name);
      this.dragged = null;
      await this.render();
    });

    for (const card of cards) this.renderCard(area, card);
  }

  private renderCard(area: HTMLElement, card: Card) {
    const el = area.createDiv({ cls: "gik-card" });
    el.setAttribute("draggable", "true");
    if (card.state === "closed") el.addClass("gik-closed");

    el.addEventListener("dragstart", () => {
      this.dragged = card;
      el.addClass("gik-dragging");
    });
    el.addEventListener("dragend", () => el.removeClass("gik-dragging"));

    if (card.githubUrl) {
      const header = el.createDiv({ cls: "gik-card-header" });
      header.createSpan({ cls: "gik-repo", text: card.repo });
      const num = header.createSpan({ cls: "gik-num", text: `#${card.number}` });
      num.addEventListener("click", (e) => {
        e.stopPropagation();
        window.open(card.githubUrl);
      });
    }

    el.createDiv({ cls: "gik-card-title", text: card.title });

    if (card.labels.length > 0) {
      const row = el.createDiv({ cls: "gik-labels" });
      for (const l of card.labels) row.createSpan({ cls: "gik-label", text: l });
    }

    if (card.mineTotal > 0 || card.allTotal > 0) this.renderEpicFooter(el, card);

    el.addEventListener("click", () => {
      this.app.workspace.openLinkText(card.file.path, "", false);
    });
  }

  /** Only sub-issues assigned to you can be drilled into; the rest have no note. */
  private renderEpicFooter(el: HTMLElement, card: Card) {
    const footer = el.createDiv({ cls: "gik-epic-footer" });
    const drillable = card.mineTotal > 0;

    if (drillable) {
      footer.addClass("gik-drillable");
      footer.setAttribute("aria-label", "Show sub-issues assigned to you");
      footer.createSpan({ cls: "gik-mine", text: `${card.mineDone}/${card.mineTotal}` });

      const bar = footer.createDiv({ cls: "gik-progress-bar" });
      const pct = Math.round((card.mineDone / card.mineTotal) * 100);
      bar.createDiv({ cls: "gik-progress-fill", attr: { style: `width:${pct}%` } });

      footer.addEventListener("click", (e) => {
        e.stopPropagation();
        this.focusStack.push(card.githubUrl);
        this.render();
      });
    }

    if (card.allTotal > 0) {
      footer.createSpan({
        cls: drillable ? "gik-all-muted" : "gik-all-only",
        text: `${card.allDone}/${card.allTotal} on GitHub`,
      });
    }
  }

  private loadCards(): Card[] {
    const folder = normalizePath(this.settings.issueFolder) + "/";
    const cards: Card[] = [];

    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!file.path.startsWith(folder)) continue;
      const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (!fm) continue;
      if (![fm.category ?? []].flat().includes(this.settings.categoryValue)) continue;

      cards.push({
        file,
        number: fm.number ?? 0,
        title: file.basename,
        repo: fm.repo ?? "",
        state: fm.github_state ?? "open",
        labels: [fm.labels ?? []].flat(),
        status: fm[this.settings.statusProperty] ?? this.settings.defaultStatus,
        githubUrl: fm.github_url ?? "",
        parentUrl: fm.parent_issue ?? null,
        mineTotal: fm.sub_issues_mine ?? 0,
        mineDone: fm.sub_issues_mine_done ?? 0,
        allTotal: fm.sub_issues_total ?? 0,
        allDone: fm.sub_issues_closed ?? 0,
      });
    }

    return cards.sort((a, b) => b.number - a.number);
  }
}
