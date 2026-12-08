#!/usr/bin/env zsh
set -euo pipefail

repo_dir="${0:A:h:h}"
manifest="$repo_dir/agents/pi-packages.txt"
[[ -r "$manifest" ]] || {
  print -u2 "Required Pi package manifest is missing or unreadable: $manifest"
  exit 1
}

# Prefer mapped local extensions and reconcile any package resource overrides.
requirements=$(command python3 "$repo_dir/scripts/pi-package-preferences.py" "$manifest")

# Pi resolves installation paths and omits them when the package is missing.
# Only user packages count: a project's package list must not satisfy this list.
inventory=$(NO_COLOR=1 FORCE_COLOR=0 command pi list)
typeset -A installed
current_source=''
for line in "${(@f)inventory}"; do
  [[ "$line" == 'Project packages:' ]] && break
  if [[ "$line" == '    '* && -n "$current_source" ]]; then
    installed_path="${line#    }"
    installed[$current_source]="$installed_path"
    # Recognize local packages even when Pi stores their source as a relative path.
    installed[$installed_path]="$installed_path"
  elif [[ "$line" == '  '[^[:space:]]* ]]; then
    current_source="${line#  }"
    current_source="${current_source% \(filtered\)}"
  fi
done

while IFS= read -r source || [[ -n "$source" ]]; do
  [[ -z "$source" ]] && continue
  if [[ "$source" == ./* ]]; then
    source="${repo_dir}/${source}"
    source="${source:A}"
  fi
  installed_path="${installed[$source]-}"
  if [[ -z "$installed_path" || ! -e "$installed_path" ]]; then
    command pi install "$source"
  fi
done <<< "$requirements"
