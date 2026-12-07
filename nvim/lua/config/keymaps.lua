-- Keymaps are automatically loaded on the VeryLazy event
-- Default keymaps that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/keymaps.lua
-- Add any additional keymaps here
--
-- Navigation
vim.keymap.set("n", "<C-o>", "<C-i>", { desc = "Jump forward" })
vim.keymap.set("n", "<C-i>", "<C-o>", { desc = "Jump backward" })
vim.keymap.set("n", "<C-]>", vim.lsp.buf.definition, { desc = "Go to definition (LSP)" })

-- Default delete/change -> blackhole
vim.keymap.set({ "n", "v" }, "d", '"_d', { desc = "Delete to black hole" })
vim.keymap.set({ "n", "v" }, "c", '"_c', { desc = "Change to black hole" })
vim.keymap.set("n", "x", '"_x', { desc = "Delete char to black hole" })

-- Explicit normal Vim delete
vim.keymap.set({ "n", "v" }, "<leader>D", "d", { desc = "Normal delete" })

-- Buffer controls
vim.keymap.set("n", "<C-e>", "<cmd>bdelete<cr>", { desc = "Close buffer" })
vim.keymap.set("n", "<C-q>", "<cmd>%bdelete<cr>", { desc = "Close all buffers" })
vim.keymap.set("n", "<leader>uR", "<cmd>RefreshTerminalSize<cr>", {
  desc = "Refresh terminal size",
})

--Vetical buffe Split
vim.keymap.set(
  "n",
  "<leader>bL",
  "<cmd>rightbelow vsplit | wincmd p | bnext | wincmd p<cr>",
  { desc = "Split buffer right" }
)
vim.keymap.set(
  "n",
  "<leader>bH",
  "<cmd>leftabove vsplit | wincmd p | bnext | wincmd p<cr>",
  { desc = "Split buffer left" }
)

-- Terminal: horizontal at bottom
vim.keymap.set({ "n", "t" }, "<c-t>", function()
  Snacks.terminal({ vim.fn.exepath("zsh"), "-i" }, { win = { position = "bottom" } })
end, { desc = "Terminal" })

-- Pi agent terminal: start an interactive Zsh so its pi() wrapper runs first.
vim.keymap.set({ "n", "t" }, "<c-p>", function()
  Snacks.terminal({ vim.fn.exepath("zsh"), "-ic", "pi" }, { count = 99, win = { position = "right" } })
end, { desc = "Pi Agent" })

-- Open file from selection/clipboard (path:line format)
vim.keymap.set("n", "<leader>of", function()
  local clip = vim.fn.getreg("*")
  clip = clip:match("^%s*(.-)%s*$") -- trim whitespace
  local path, line = clip:match("^(.+):(%d+)$")
  if not path then
    path = clip
  end
  if path == "" then
    return
  end
  vim.schedule(function()
    vim.cmd("edit " .. vim.fn.fnameescape(path))
    if line then
      vim.cmd(line)
    end
  end)
end, { desc = "Open file from selection" })

--Window size move
vim.keymap.set("n", "<leader>w.", "<cmd>vertical resize +10<cr>", { desc = "Wider" })
vim.keymap.set("n", "<leader>w,", "<cmd>vertical resize -10<cr>", { desc = "Narrower" })
