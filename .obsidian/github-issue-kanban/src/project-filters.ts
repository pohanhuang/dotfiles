// Base Board renders both the filter pills and card tags as spans.
const pillSelector = ".base-board-filter-pill";
const clearSelector = ".base-board-filter-clear";
const filterControls = ".gik-project-pill, .gik-project-card-tag";
const project = (el: HTMLElement) => el.textContent?.trim().toLowerCase();
const isProject = (el: HTMLElement) => ["neuvector", "harvester"].includes(project(el) ?? "");

export function attachProjectFilters(root: HTMLElement): () => void {
  const pills = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>(pillSelector));
  const enhance = () => {
    root.querySelectorAll<HTMLElement>(`${pillSelector}, .base-board-card-tag`).forEach((el) => {
      if (!isProject(el)) return;
      el.classList.add(el.matches(pillSelector) ? "gik-project-pill" : "gik-project-card-tag");
      el.setAttribute("role", "button");
      el.tabIndex = 0;
    });
    root.querySelectorAll<HTMLElement>(clearSelector).forEach((el) => {
      el.setAttribute("role", "button");
      el.tabIndex = 0;
    });
  };
  function activate(event: MouseEvent | KeyboardEvent) {
    // Native synthetic clicks below should reach Base Board's own pill handlers.
    if (!event.isTrusted || ("key" in event && !["Enter", " "].includes(event.key))) return;
    const el = (event.target as Element | null)?.closest?.<HTMLElement>(`${filterControls}, ${clearSelector}`);
    if (!el) return;
    if (el.matches(clearSelector)) {
      if (event.type === "keydown") {
        event.preventDefault();
        el.click();
      }
      return;
    }
    const board = el.closest<HTMLElement>(".base-board-container");
    if (!board) return;
    const all = pills(board);
    const matches = all.filter((pill) => project(pill) === project(el));
    if (!matches.length) return;
    event.preventDefault();
    event.stopPropagation();
    const active = all.filter((pill) => pill.classList.contains("is-active"));
    const alreadySelected = active.length > 0 && active.every((pill) => matches.includes(pill));
    board.querySelector<HTMLElement>(clearSelector)?.click();
    if (!alreadySelected) matches.forEach((pill) => pill.click());
  }

  root.classList.add("gik-project-filters");
  const observer = new MutationObserver(enhance);
  observer.observe(root, { childList: true, subtree: true });
  enhance();
  root.addEventListener("click", activate, true);
  root.addEventListener("keydown", activate, true);
  return () => {
    observer.disconnect();
    root.removeEventListener("click", activate, true);
    root.removeEventListener("keydown", activate, true);
    root.classList.remove("gik-project-filters");
    root.querySelectorAll<HTMLElement>(`${filterControls}, ${clearSelector}`).forEach((el) => {
      el.classList.remove("gik-project-pill", "gik-project-card-tag");
      el.removeAttribute("role");
      el.removeAttribute("tabindex");
    });
  };
}
