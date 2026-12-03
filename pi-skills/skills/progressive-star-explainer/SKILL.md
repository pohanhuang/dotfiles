---
name: progressive-star-explainer
description: Explain a technical behavior at ELI5 or developer/professional depth with STAR structure and practical examples. Use when a user asks why something happens, requests a simple explanation, or wants a technical explanation with an actionable example.
---

# Progressive STAR explainer

Explain the user's actual question from the evidence available in code,
configuration, output, screenshots, or documentation. Do not guess a cause
when it can be checked. Answer **why it happens** before proposing how to
change it.

## Depths

Use the depth the user asks for. If unspecified, start with **ELI5** and offer
the technical explanation rather than dumping every detail.

1. **ELI5** — a 2–4 sentence explanation using a familiar analogy and no
   unexplained jargon.
2. **Developer / professional** — the implementation or configuration path,
   scope and precedence, lifecycle/state, edge cases, trade-offs, and safer
   alternatives. Include one practical example: the relevant user action,
   keybinding, setting, command, or workflow, plus how to verify it.

Introduce terminology only when needed, and define it on first use. Do not
repeat the same explanation with harder words.

## STAR format

Use these headings for every requested level:

- **Situation:** What the user observed.
- **Task:** What they want to understand or achieve.
- **Action:** The causal chain, or the concrete steps to take.
- **Result:** What happens or how to verify the change.

For a question that only asks "why," **Action** describes what caused the
behavior; it is not an invented instruction for the user.

## Examples

Include a relevant, minimal example when explaining a keybinding, setting,
command, API, or abstraction. Mark examples clearly, do not invent unverified
paths or values, and state the expected result.

## Output templates

### One level

```markdown
## <ELI5 | Developer / professional>

**Situation:** ...
**Task:** ...
**Action:** ...
**Result:** ...

**Example:** ...
Expected result: ...
```

### Gradual explanation

```markdown
## ELI5
**Situation:** ...
**Task:** ...
**Action:** ...
**Result:** ...

## Developer / professional
**Situation:** ...
**Task:** ...
**Action:** ...
**Result:** ...
```

End with a **Next step** only when the user wants to fix, configure, or choose
something.

## Example: accidental Neovim terminal

### ELI5

**Situation:** A new box appeared below Pi.
**Task:** Explain why it appeared.
**Action:** Neovim heard a shortcut that means "make a terminal box."
**Result:** Pressing that shortcut opens the extra box.

**Example:** Pressing Ctrl-t while Pi is focused can open a shell pane.
Expected result: a terminal appears.

### Developer / professional

**Situation:** The same keybinding behaves differently depending on focus.
**Task:** Understand the scope.
**Action:** Neovim mappings are mode-specific. `{ "n", "t" }` registers the
same callback for normal and terminal modes, so terminal-focused Pi input can
trigger the callback. Prefer narrow mode scope to avoid intercepting a program's
own input.
**Result:** The shortcut is predictable and does not create competing terminal
panes.

**Practical example:**
```lua
vim.keymap.set("n", "<C-t>", open_terminal)
```
Expected result: the terminal shortcut runs in normal mode, not while Pi has
terminal focus.
