"""Exercise package bootstrap without network access or real user settings."""

import json
import os
from pathlib import Path
import pty
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]

# Pi installs/updates perform external network operations. This executable models
# their inventory and filesystem side effects; the real Zsh scripts run unchanged.
FAKE_PI = r'''#!/usr/bin/env python3
import json
import os
from pathlib import Path
import sys

args = sys.argv[1:]
state_path = Path(os.environ["PACKAGE_STATE"])
state = json.loads(state_path.read_text())
with open(os.environ["COMMAND_LOG"], "a") as log:
    log.write(json.dumps(args) + "\n")
command = args[0] if args else ""
if command == os.environ.get("FAIL_COMMAND"):
    sys.exit(23)
if command == "list":
    print("User packages:")
    for source, path in state.items():
        print("  " + source)
        if Path(path).exists():
            print("    " + path)
    print("\nProject packages:")
    print("  npm:project-only")
    print("    " + os.environ["PROJECT_PACKAGE"])
elif command == "install":
    source = args[1]
    if source.startswith("/"):
        path = Path(source)
        if not path.exists():
            sys.exit(24)
        source = os.path.relpath(path, Path.home() / ".pi/agent")
    else:
        path = Path.home() / "installed" / source.replace("/", "_")
        path.mkdir(parents=True, exist_ok=True)
    state[source] = str(path)
    state_path.write_text(json.dumps(state))
elif command == "update":
    pass
else:
    sys.exit(int(os.environ.get("LAUNCH_STATUS", "0")))
'''


class PiPackageHarness(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.repo = self.base / "dotfiles with spaces"
        for relative in (
            "zsh/.zshrc.d/agent.zsh",
            "scripts/setup-pi.zsh",
            "scripts/ensure-pi-packages.zsh",
            "scripts/pi-package-preferences.py",
            "agents/AGENTS.md",
        ):
            source = ROOT / relative
            if source.exists():
                target = self.repo / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(source, target)
        (self.repo / "pi-skills").mkdir(parents=True)
        (self.repo / "agents/pi-packages.txt").write_text(
            "# Required packages\n\nnpm:required\n"
            "git:github.com/obra/superpowers\n./pi-skills\n"
        )
        self.home = self.base / "home"
        self.home.mkdir()
        self.bin = self.base / "bin"
        self.bin.mkdir()
        fake = self.bin / "pi"
        fake.write_text(FAKE_PI)
        fake.chmod(0o755)
        git = self.bin / "git"
        git.write_text("#!/bin/sh\nexit 0\n")
        git.chmod(0o755)
        self.log = self.base / "calls.jsonl"
        self.state = self.base / "packages.json"
        self.state.write_text("{}")
        self.project = self.base / "project-package"
        self.project.mkdir()
        self.env = {
            **os.environ,
            "HOME": str(self.home),
            "PATH": str(self.bin) + os.pathsep + os.environ["PATH"],
            "PACKAGE_STATE": str(self.state),
            "COMMAND_LOG": str(self.log),
            "PROJECT_PACKAGE": str(self.project),
        }
        for name in ("FAIL_COMMAND", "LAUNCH_STATUS", "PI_CODING_AGENT_DIR"):
            self.env.pop(name, None)

    def configured(self, source, path=None, exists=True):
        state = json.loads(self.state.read_text())
        path = path or self.home / "installed" / source.replace("/", "_")
        if exists:
            path.mkdir(parents=True, exist_ok=True)
        state[source] = str(path)
        self.state.write_text(json.dumps(state))

    def complete_inventory(self):
        self.configured("npm:required")
        self.configured("git:github.com/obra/superpowers")
        self.configured("../../dotfiles with spaces/pi-skills", self.repo / "pi-skills")

    def run_wrapper(self, *args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE):
        return subprocess.run(
            ["zsh", "-fc", 'source "$1"; shift; pi "$@"', "test",
             str(self.repo / "zsh/.zshrc.d/agent.zsh"), *args],
            cwd=self.base, env=self.env, text=True, stdin=stdin, stdout=stdout,
            stderr=subprocess.PIPE,
        )

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()]


class PiPackagesTest(PiPackageHarness):
    def test_bare_terminal_launch_submits_superpowers_skill(self):
        self.complete_inventory()
        master, terminal = pty.openpty()
        self.addCleanup(os.close, master)
        self.addCleanup(os.close, terminal)
        result = self.run_wrapper(stdin=terminal, stdout=terminal)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.calls()[-2:], [["update", "--all"],
                                             ["/skill:using-superpowers"]])

    def test_bare_launch_with_redirected_stdin_does_not_add_a_prompt(self):
        self.complete_inventory()
        master, terminal = pty.openpty()
        self.addCleanup(os.close, master)
        self.addCleanup(os.close, terminal)
        result = self.run_wrapper(stdout=terminal)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.calls()[-1], [])

    def test_missing_packages_are_installed_before_update_and_launch(self):
        result = self.run_wrapper("--continue", "a prompt with spaces")
        self.assertEqual(result.returncode, 0, result.stderr)
        calls = self.calls()
        self.assertEqual([c for c in calls if c[0] == "install"], [
            ["install", "npm:required"],
            ["install", "git:github.com/obra/superpowers"],
            ["install", str(self.repo / "pi-skills")],
        ])
        self.assertEqual(calls[-2:], [["update", "--all"],
                                    ["--continue", "a prompt with spaces"]])

    def test_installed_packages_and_extras_are_preserved(self):
        self.complete_inventory()
        self.configured("npm:extra")
        original = self.state.read_text()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(any(c[0] == "install" for c in self.calls()))
        self.assertEqual(self.state.read_text(), original)

    def test_registered_package_with_missing_files_is_reinstalled(self):
        self.complete_inventory()
        path = Path(json.loads(self.state.read_text())["npm:required"])
        path.rmdir()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([c for c in self.calls() if c[0] == "install"],
                         [["install", "npm:required"]])
        self.assertTrue(path.exists())

    def test_project_package_does_not_satisfy_global_requirement(self):
        (self.repo / "agents/pi-packages.txt").write_text("npm:project-only\n")
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn(["install", "npm:project-only"], self.calls())

    def test_inventory_failure_blocks_install_update_and_launch(self):
        self.env["FAIL_COMMAND"] = "list"
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 23)
        self.assertEqual(self.calls(), [["list"]])

    def test_install_failure_blocks_update_and_launch(self):
        self.env["FAIL_COMMAND"] = "install"
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 23)
        self.assertFalse(any(c[0] in ("update", "--continue") for c in self.calls()))

    def test_update_failure_blocks_launch(self):
        self.complete_inventory()
        self.env["FAIL_COMMAND"] = "update"
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 23)
        self.assertNotIn(["--continue"], self.calls())

    def test_launch_exit_status_is_preserved(self):
        self.complete_inventory()
        self.env["LAUNCH_STATUS"] = "7"
        self.assertEqual(self.run_wrapper("--continue").returncode, 7)

    def test_missing_manifest_blocks_update_and_launch(self):
        (self.repo / "agents/pi-packages.txt").unlink()
        result = self.run_wrapper("--continue")
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(self.log.exists())

    def test_setup_uses_same_manifest(self):
        result = subprocess.run(
            ["zsh", str(self.repo / "scripts/setup-pi.zsh")],
            cwd=self.base, env=self.env, text=True, capture_output=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([c for c in self.calls() if c[0] == "install"], [
            ["install", "npm:required"],
            ["install", "git:github.com/obra/superpowers"],
            ["install", str(self.repo / "pi-skills")],
        ])
        self.assertEqual((self.home / ".pi/agent/AGENTS.md").read_text(),
                         (self.repo / "agents/AGENTS.md").read_text())


if __name__ == "__main__":
    unittest.main()
