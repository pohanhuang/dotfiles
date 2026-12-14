import assert from "node:assert/strict";
import test from "node:test";
import { readSettings } from "../src/types";

test("drops the legacy GitHub token without changing the other saved settings", () => {
  const saved = {
    githubToken: "example-old-token",
    githubUsername: "octocat",
    repositories: ["octocat/example"],
    jiraBoardUrl: "https://jira.example.org/secure/RapidBoard.jspa?rapidView=1&quickFilter=2",
    statusProperty: "local_status",
  };
  const { githubToken, ...expected } = saved;
  const { settings, removedLegacyToken } = readSettings(saved);
  assert.equal(removedLegacyToken, true);
  assert.equal(Object.hasOwn(settings, "githubToken"), false);
  assert.ok(!JSON.stringify(settings).includes(githubToken));
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(settings[key as keyof typeof settings], value);
  }
});

test("does not request a settings rewrite on fresh installs or after cleanup", () => {
  assert.equal(readSettings(null).removedLegacyToken, false);
  const { settings } = readSettings({ githubToken: "" });
  assert.equal(readSettings(settings).removedLegacyToken, false);
  assert.equal(Object.hasOwn(settings, "githubToken"), false);
});

test("uses the current Base Board view ID for default and legacy settings", () => {
  assert.equal(readSettings(null).settings.boardViewType, "base-board");
  assert.equal(readSettings({ boardViewType: "kanban" }).settings.boardViewType, "base-board");
  assert.equal(readSettings({ boardViewType: "kanbase" }).settings.boardViewType, "kanbase");
});
