# Install the dotfiles auto-sync job without changing unrelated crontab entries.

# %x is the sourced file; inside the function %N would be the function name.
_dotfiles_cron_script="${(%):-%x}"

_dotfiles_install_cron() {
  emulate -L zsh
  set -euo pipefail

  local script_path repo_dir zsh_path git_path pi_path begin_marker end_marker current without_managed_block
  script_path="$_dotfiles_cron_script"
  repo_dir="${script_path:A:h:h}"
  zsh_path="${commands[zsh]:-zsh}"
  git_path="${commands[git]:-git}"
  pi_path="${commands[pi]:-pi}"
  begin_marker='# >>> dotfiles auto-sync >>>'
  end_marker='# <<< dotfiles auto-sync <<<'

  current="$(crontab -l 2>/dev/null || true)"
  without_managed_block="$(print -r -- "$current" | awk -v begin="$begin_marker" -v end="$end_marker" '
    $0 == begin { managed = 1; next }
    $0 == end { managed = 0; next }
    !managed { print }
  ')"

  {
    [[ -z "$without_managed_block" ]] || print -r -- "$without_managed_block"
    print -r -- "$begin_marker"
    print -r -- "0 */6 * * * ZDOTDIR=$repo_dir/zsh $zsh_path -c 'cd $repo_dir && $git_path pull && source scripts/src.zsh'"
    print -r -- "0 */6 * * * PATH=${pi_path:h}:/usr/bin:/bin $zsh_path -c '$zsh_path $repo_dir/scripts/ensure-pi-packages.zsh && $pi_path update --all' >> \$HOME/.cache/pi-update.log 2>&1"
    print -r -- "$end_marker"
  } | crontab -
}

_dotfiles_install_cron
unset -f _dotfiles_install_cron
unset _dotfiles_cron_script
