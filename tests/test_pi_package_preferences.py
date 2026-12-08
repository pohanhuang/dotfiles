"""Local extensions take precedence without deleting user code or settings."""

import json
from test_pi_packages import PiPackageHarness


class PiPackagePreferencesTest(PiPackageHarness):
    def setUp(self):
        super().setUp()
        self.agent = self.home / ".pi/agent"
        self.extensions = self.agent / "extensions"
        self.extensions.mkdir(parents=True)
        self.settings = self.agent / "settings.json"
        (self.repo / "agents/pi-packages.txt").write_text(
            "npm:required | required.ts required/index.ts\n"
        )

    def local_extension(self):
        local = self.extensions / "required.ts"
        local.write_text("export default function () {}\n")
        return local

    def installed_package(self, package="npm:required"):
        self.configured(package if isinstance(package, str) else package["source"])
        original = {"packages": [package, "npm:unrelated"], "defaultModel": "keep-me"}
        self.settings.write_text(json.dumps(original))
        return original

    def installs(self):
        return [c for c in self.calls() if c[0] == "install"]

    def test_local_file_skips_fallback_install_and_is_untouched(self):
        local = self.local_extension()
        before = local.read_bytes()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.installs(), [])
        self.assertEqual(local.read_bytes(), before)
        self.assertFalse(self.settings.exists())

    def test_valid_symlink_and_directory_entrypoint_count_as_local(self):
        entrypoint = self.extensions / "required/index.ts"
        entrypoint.parent.mkdir()
        entrypoint.write_text("export default function () {}\n")
        link = self.extensions / "required.ts"
        link.symlink_to(entrypoint)
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.installs(), [])
        self.assertTrue(link.is_symlink())
        link.unlink()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.installs(), [])

    def test_broken_symlink_does_not_suppress_fallback(self):
        local = self.extensions / "required.ts"
        local.symlink_to(self.extensions / "missing.ts")
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.installs(), [["install", "npm:required"]])
        self.assertTrue(local.is_symlink())

    def test_unrelated_local_extension_does_not_suppress_fallback(self):
        (self.extensions / "unrelated.ts").write_text("export default function () {}\n")
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.installs(), [["install", "npm:required"]])

    def test_registered_counterpart_is_disabled_and_restored_when_local_is_removed(self):
        original = self.installed_package()
        local = self.local_extension()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        expected = {**original, "packages": [
            {"source": "npm:required", "extensions": []}, "npm:unrelated",
        ]}
        self.assertEqual(json.loads(self.settings.read_text()), expected)
        self.assertEqual(self.installs(), [])
        before = self.settings.stat().st_mtime_ns
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.settings.stat().st_mtime_ns, before)
        local.unlink()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(self.settings.read_text()), original)
        self.assertEqual(self.installs(), [])

    def test_package_resource_filters_and_other_settings_are_preserved(self):
        package = {"source": "npm:required", "extensions": ["custom.ts"], "skills": []}
        original = self.installed_package(package)
        local = self.local_extension()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        disabled = json.loads(self.settings.read_text())
        self.assertEqual(disabled["packages"][0], {**package, "extensions": []})
        disabled["theme"] = "user-changed-theme"
        self.settings.write_text(json.dumps(disabled))
        local.unlink()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(self.settings.read_text()),
                         {**original, "theme": "user-changed-theme"})

    def test_existing_user_disabled_package_remains_disabled(self):
        original = self.installed_package({"source": "npm:required", "extensions": []})
        local = self.local_extension()
        for present in (True, False):
            if not present:
                local.unlink()
            result = self.run_wrapper("--continue")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(self.settings.read_text()), original)

    def test_pinned_counterpart_is_disabled_without_changing_version(self):
        original = self.installed_package("npm:required@1.2.3")
        local = self.local_extension()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(self.settings.read_text())["packages"][0],
                         {"source": "npm:required@1.2.3", "extensions": []})
        local.unlink()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(self.settings.read_text()), original)
        self.assertEqual(self.installs(), [])

    def test_custom_agent_directory_is_respected(self):
        custom = self.base / "custom agent"
        extensions = custom / "extensions"
        extensions.mkdir(parents=True)
        (extensions / "required.ts").write_text("export default function () {}\n")
        self.env["PI_CODING_AGENT_DIR"] = str(custom)
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.installs(), [])

    def test_settings_symlink_and_permissions_are_preserved(self):
        self.installed_package()
        target = self.base / "user-settings.json"
        self.settings.rename(target)
        target.chmod(0o600)
        self.settings.symlink_to(target)
        self.local_extension()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(self.settings.is_symlink())
        self.assertEqual(target.stat().st_mode & 0o777, 0o600)
        self.assertEqual(json.loads(target.read_text())["packages"][0]["extensions"], [])

    def test_independently_changed_package_filters_are_not_blindly_restored(self):
        self.installed_package()
        local = self.local_extension()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        settings = json.loads(self.settings.read_text())
        settings["packages"][0]["extensions"] = ["user-choice.ts"]
        self.settings.write_text(json.dumps(settings))
        local.unlink()
        result = self.run_wrapper("--continue")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(self.settings.read_text()), settings)

    def test_invalid_settings_blocks_launch_without_overwriting_file(self):
        self.local_extension()
        self.settings.write_text("{ invalid json")
        result = self.run_wrapper("--continue")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.settings.read_text(), "{ invalid json")
        self.assertFalse(self.log.exists())
