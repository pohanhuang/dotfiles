"""Validate shell environment bootstrap."""

from pathlib import Path
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[1]
HOMEBREW_COMPLETIONS = "/opt/homebrew/share/zsh/site-functions"


class ZshenvTest(unittest.TestCase):
    def test_homebrew_completion_directory_is_not_in_fpath(self):
        result = subprocess.run(
            [
                "zsh",
                "-dfc",
                'source "$1"; (( ${fpath[(Ie)$2]} == 0 ))',
                "test",
                str(ROOT / "zsh/.zshenv"),
                HOMEBREW_COMPLETIONS,
            ],
            text=True,
            capture_output=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
