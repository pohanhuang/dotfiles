import { App, Modal, TFile, normalizePath, parseYaml, stringifyYaml } from "obsidian";
import { layoutMoves } from "./layout";
import { PluginSettings } from "./types";

async function ensureFolder(app: App, path: string): Promise<void> {
  let current = "";
  for (const part of normalizePath(path).split("/")) {
    current = current ? `${current}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(current)) {
      await app.vault.createFolder(current).catch(() => {});
    }
  }
}

function replaceFolderFilter(value: unknown): unknown {
  if (typeof value === "string") {
    if (value === 'file.folder == "Issues"') return 'file.folder == "Sources/GitHub/Issues"';
    if (value === 'file.folder == "Tasks"') return 'file.folder == "Archive/Manual Tasks"';
    return value;
  }
  if (Array.isArray(value)) return value.map(replaceFolderFilter);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, replaceFolderFilter(child)]));
  }
  return value;
}

async function updateBaseFilters(app: App, path: string): Promise<void> {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) return;
  const parsed = parseYaml(await app.vault.read(file));
  await app.vault.modify(file, stringifyYaml(replaceFolderFilter(parsed)));
}

export async function migrateVaultLayout(
  app: App,
  settings: PluginSettings
): Promise<{ settings: PluginSettings; moved: string[]; skipped: string[] }> {
  const moved: string[] = [];
  const skipped: string[] = [];

  for (const [from, to] of layoutMoves()) {
    const source = app.vault.getAbstractFileByPath(from);
    const target = app.vault.getAbstractFileByPath(to);
    if (!source || target) {
      skipped.push(from);
      continue;
    }
    await ensureFolder(app, to.substring(0, to.lastIndexOf("/")));
    await app.fileManager.renameFile(source, to);
    moved.push(`${from} → ${to}`);
  }

  await updateBaseFilters(app, "Bases/GitHub Issues.base");
  await updateBaseFilters(app, "Bases/Po.base");
  return {
    settings: {
      ...settings,
      issueFolder: "Sources/GitHub/Issues",
      prFolder: "Sources/GitHub/Pull Requests",
    },
    moved,
    skipped,
  };
}

export class LayoutMigrationModal extends Modal {
  constructor(
    app: App,
    private onConfirm: () => Promise<void>
  ) {
    super(app);
  }

  onOpen() {
    this.titleEl.setText("Migrate vault to sources and notes layout");
    this.contentEl.createEl("p", { text: "Obsidian will update links while moving:" });
    const list = this.contentEl.createEl("ul");
    for (const [from, to] of layoutMoves()) list.createEl("li", { text: `${from} → ${to}` });

    const buttons = this.contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = buttons.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());
    const confirm = buttons.createEl("button", { text: "Migrate", cls: "mod-cta" });
    confirm.addEventListener("click", async () => {
      confirm.disabled = true;
      await this.onConfirm();
      this.close();
    });
  }
}
