#!/usr/bin/env zsh
set -euo pipefail

repo_dir="${0:A:h:h}"

command -v pi >/dev/null || {
  print -u2 'pi is required; install it before running this script.'
  exit 1
}

git config --global core.excludesFile "$repo_dir/git/ignore"

command zsh "$repo_dir/scripts/ensure-pi-packages.zsh"
mkdir -p "$HOME/.pi/agent"
cp "$repo_dir/agents/AGENTS.md" "$HOME/.pi/agent/AGENTS.md"
