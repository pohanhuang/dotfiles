# Better ls
alias ls='eza --icons auto'

# Detailed listing
alias ll='eza -lh --icons --git'

# Detailed listing including hidden files
alias la='eza -lah --icons auto --git'

# Tree view
alias tree='eza --tree --icons auto'

# Reuse ls completions for eza (avoids defining a separate completion function)
compdef eza=ls

# Better cat
alias cat='bat --plain --pager=never'

# =========================================================
# Core utilities
# =========================================================

alias grep='rg --color=auto'
alias diff='diff --color=auto'
alias df='df -h'

# =========================================================
# Navigation
# =========================================================

alias -- -='cd -'  # -- prevents - being parsed as a flag; cd - jumps to previous directory

lf() { # zsh follow lf navigation
    tmp=$(mktemp)
    command lf -last-dir-path="$tmp" "$@"
    if [ -f "$tmp" ]; then
        dir=$(cat "$tmp")
        rm -f "$tmp"
        [ -d "$dir" ] && [ "$dir" != "$(pwd)" ] && cd "$dir"
    fi
}

# =========================================================
# Editor
# =========================================================

alias vim='nvim'
alias nv='nvim'

# Update this dotfiles repository, then reload its configuration.
alias src='source "${ZDOTDIR:A:h}/scripts/pull-src.zsh"'

# =========================================================
# Git
# =========================================================

alias glog='PAGER="less -F -X" git log'                              # -F quit if one screen, -X no clear on exit
alias gadog='PAGER="less -F -X" git log --all --decorate --oneline --graph'
alias lz='lazygit'
alias rbum='git fetch upstream && git rebase upstream/main'
alias rbuma='git fetch upstream && git rebase upstream/master'
alias rbom='git fetch origin && git rebase origin/main'
alias rboma='git fetch origin && git rebase origin/master'
alias rbumd='git fetch upstream && git rebase upstream/harvester-dev'
alias dotfiles='git --git-dir=$HOME/.dotfiles --work-tree=$HOME'

# Fork an upstream GitHub repository into the authenticated account, clone the
# fork, and configure the source repository as the `upstream` remote.
# Usage: gfork harvester/pcidevices
# Result: origin=<authenticated-user>/pcidevices, upstream=harvester/pcidevices
gfork() {
    if (( $# != 1 )); then
        print -u2 'Usage: gfork <owner/repository>'
        return 2
    fi

    if (( ! $+commands[gh] )); then
        print -u2 'gfork: GitHub CLI (gh) is required.'
        return 127
    fi

    gh repo fork "$1" --clone
}

# =========================================================
# Environment loader
# =========================================================

# Usage: loadenv <name>  — sources zsh/env/<name>.sh
loadenv() {
    local env_dir="${ZDOTDIR:-$HOME/.config/zsh}/env"
    local file="${env_dir}/${1}.sh"
    if [[ ! -f "$file" ]]; then
        echo "loadenv: no env '${1}' (looked in ${env_dir})" >&2
        return 1
    fi
    source "$file"
}

# =========================================================
# Kubernetes
# =========================================================

alias k='kubectl '
alias kbds='kubectl describe '
alias kbg='kubectl get '
alias kbl='kubectl log '

# =========================================================
# Video
# =========================================================

alias stream='mpv av://v4l2:/dev/video4 --fullscreen --demuxer-lavf-o=input_format=mjpeg,framerate=30 --profile=low-latency --untimed'
