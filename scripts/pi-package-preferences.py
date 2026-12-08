#!/usr/bin/env python3
"""Select fallback packages and reversibly prefer explicitly mapped local code."""

import json
import os
from pathlib import Path
import stat
import sys
import tempfile


def read_json(path):
    if not path.exists():
        return {}
    value = json.loads(path.read_text())
    if not isinstance(value, dict):
        raise ValueError(f"Expected a JSON object: {path}")
    return value


def write_json(path, value, previous):
    if value == previous:
        return
    # Keep user-managed settings symlinks intact; atomically replace their target.
    path = path.resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    mode = stat.S_IMODE(path.stat().st_mode) if path.exists() else 0o600
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as file:
            temporary = Path(file.name)
            json.dump(value, file, indent=2, ensure_ascii=False)
            file.write("\n")
        temporary.chmod(mode)
        temporary.replace(path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def package_identity(source):
    # Apply precedence to pinned versions too, without changing the selected ref.
    if source.startswith("npm:") and "@" in source[5:]:
        return source.rsplit("@", 1)[0]
    return source


def main(manifest):
    agent = Path(os.environ.get("PI_CODING_AGENT_DIR", "~/.pi/agent")).expanduser()
    requirements = []
    local_packages = set()
    for line in manifest.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        source, _, alternatives = line.partition("|")
        source = source.strip()
        if not source:
            raise ValueError("A manifest entry must name a package")
        local = False
        for name in alternatives.split():
            relative = Path(name)
            if relative.is_absolute() or ".." in relative.parts:
                raise ValueError(f"Local extension must be relative to extensions/: {name}")
            # is_file follows valid symlinks but rejects directories and broken links.
            if relative.suffix not in (".ts", ".js"):
                raise ValueError(f"Name an extension entrypoint file: {name}")
            local |= (agent / "extensions" / relative).is_file()
        if local:
            local_packages.add(package_identity(source))
        else:
            requirements.append(source)

    settings_path = agent / "settings.json"
    state_path = agent / "dotfiles-package-preferences.json"
    settings = read_json(settings_path)
    previous_state = read_json(state_path)
    packages = settings.get("packages", [])
    if not isinstance(packages, list):
        raise ValueError("settings.json packages must be an array")
    updated_packages = []
    next_state = {}
    for package in packages:
        source = package if isinstance(package, str) else package["source"]
        record = previous_state.get(source)
        # Restore only our own override; respect independently edited package entries.
        original = record["original"] if record and package == record["disabled"] else package
        replacement = package
        if package_identity(source) in local_packages:
            replacement = {"source": original} if isinstance(original, str) else dict(original)
            replacement["extensions"] = []
            if replacement != original:
                next_state[source] = {"original": original, "disabled": replacement}
        elif record and package == record["disabled"]:
            replacement = original
        updated_packages.append(replacement)

    updated_settings = dict(settings)
    if updated_packages != packages:
        updated_settings["packages"] = updated_packages
    # Record originals before disabling anything; remove recovery records only after
    # settings are restored, so an interrupted write remains recoverable on next run.
    recovery_state = {**previous_state, **next_state}
    write_json(state_path, recovery_state, previous_state)
    write_json(settings_path, updated_settings, settings)
    write_json(state_path, next_state, recovery_state)
    configured = {
        package_identity(p if isinstance(p, str) else p["source"]):
        p if isinstance(p, str) else p["source"]
        for p in updated_packages
    }
    for source in requirements:
        # An unpinned requirement accepts the user's already configured version.
        print(configured.get(source, source) if source == package_identity(source) else source)


if __name__ == "__main__":
    try:
        main(Path(sys.argv[1]))
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"Pi package preferences failed: {error}", file=sys.stderr)
        sys.exit(1)
