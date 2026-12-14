// Load ~/.pi/agent/rules/<name>.md when the cwd matches that rule's glob.
// Add a rule: drop in rules/<name>.md and add a line below.
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

const HOME = homedir()
const RULES_DIR = join(HOME, ".pi", "agent", "rules")
const SCOPES: Record<string, string> = {
  harvester: "*/harvester/*",
  neuvector: "*/neuvector/*",
  dotfiles: `${HOME}/.config/dotfiles/*`,
}

const matches = (glob: string, cwd: string) =>
  new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`).test(`${cwd}/`)

export default function (pi: ExtensionAPI) {
  pi.on("before_agent_start", async (event) => {
    const cwd = event.systemPromptOptions.cwd
    let prompt = event.systemPrompt
    for (const [name, glob] of Object.entries(SCOPES)) {
      const file = join(RULES_DIR, `${name}.md`)
      if (matches(glob, cwd) && existsSync(file))
        prompt += `\n\n<${name}_rules>\n${readFileSync(file, "utf8")}\n</${name}_rules>`
    }
    return prompt === event.systemPrompt ? undefined : { systemPrompt: prompt }
  })
}
