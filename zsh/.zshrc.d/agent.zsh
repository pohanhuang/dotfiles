# Keep the Pi agent instructions synced with this repository.
_dotfiles_dir="${${(%):-%N}:A:h:h:h}"
mkdir -p "$HOME/.pi/agent"
if [[ -f "$_dotfiles_dir/agents/AGENTS.md" ]] &&
  ! cmp -s "$_dotfiles_dir/agents/AGENTS.md" "$HOME/.pi/agent/AGENTS.md"; then
  cp "$_dotfiles_dir/agents/AGENTS.md" "$HOME/.pi/agent/AGENTS.md"
fi
if [[ -f "$_dotfiles_dir/agents/keybindings.json" ]] &&
  ! cmp -s "$_dotfiles_dir/agents/keybindings.json" "$HOME/.pi/agent/keybindings.json"; then
  cp "$_dotfiles_dir/agents/keybindings.json" "$HOME/.pi/agent/keybindings.json"
fi
unset _dotfiles_dir

# Ensure required packages and keep Pi current before running it.
pi() {
  local repo_dir="${${(%):-%x}:A:h:h:h}"
  command zsh "$repo_dir/scripts/ensure-pi-packages.zsh" || return
  command pi update --all || return
  if (( $# == 0 )) && [[ -t 0 && -t 1 ]]; then
    set -- '/skill:using-superpowers'
  fi
  command pi "$@"
}
