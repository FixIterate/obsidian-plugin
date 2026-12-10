# macOS Chinese punctuation workaround for Obsidian Terminal

This workaround fixes Chinese punctuation being emitted as ASCII punctuation with WeType (微信输入法) in Obsidian's Terminal plugin. It also backports composition-start cursor synchronization. The user confirmed that typing worked after applying it to an existing terminal without restarting Obsidian or its shell.

This is a downstream workaround using private xterm.js APIs, not a proposed general upstream fix. The persistent installer supports **Terminal 3.30.0 only**. Installing this repository's main Obsidian Plugin does not automatically install this separate patch.

## Observed environment and failure

| Component | Observed value |
| --- | --- |
| OS | macOS 15.5 |
| Input method | WeType 3.0.3, Chinese mode |
| Obsidian | Runtime 1.15.1; installer 1.13.7 |
| Electron / Chromium | 43.3.0 / 150.0.7871.212 |
| Terminal plugin | polyipseity/obsidian-terminal 3.30.0, bundled xterm.js |

Pressing the comma key produced this event sequence before the workaround:

```text
onData: ","
keydown: key="," keyCode=188 isComposing=false defaultPrevented=true
keyup:   key="," keyCode=188 isComposing=false
```

The ASCII comma had already been sent during `keydown`, and the default action was prevented. No subsequent punctuation `beforeinput` or `input` event was observed for that key. Ordinary Chinese text composition did use `keyCode=229`. This trace supports the early-keydown failure mechanism; it does not establish identical behavior for every third-party IME.

## What changes

For unmodified ASCII punctuation keys on macOS, the patch lets the browser/IME commit text rather than immediately sending the physical key's ASCII value. It forwards the final `insertText` data exactly as submitted. English punctuation remains English; the patch does not translate punctuation. Ctrl/Alt/Meta combinations, active composition, keyCode 229, screen-reader mode and custom key mappings retain their existing paths.

On composition start, it synchronizes the hidden textarea with the current terminal cursor and immediately updates composition positioning. This part follows the already merged [xterm.js PR #5759](https://github.com/xtermjs/xterm.js/pull/5759).

## Apply to the current session

1. Open Obsidian Developer Tools and review/paste the entire `ime-fix.js` file into its console.
2. Run the following in the same console. It patches existing terminal objects and the constructor used by future terminal objects, without sending test input to the shell or restarting sessions.

```javascript
const imeTerminals = app.workspace.getLeavesOfType('terminal:terminal')
  .map(leaf => leaf.view.emulator?.terminal)
  .filter(Boolean);
if (!imeTerminals.length) throw new Error('Open an integrated Terminal first.');
installTerminalImeFix(imeTerminals[0].constructor, imeTerminals);
```

The runtime patch lasts until Obsidian or the Terminal plugin is reloaded. Repeating the call is safe for already patched terminal objects. If patching fails after an upstream update, restore the original bundle and restart the plugin only after saving the affected sessions.

## Persist across application restarts

Keep `apply.py` and `ime-fix.js` in the same directory. The script modifies only `.obsidian/plugins/terminal/main.js`, saves the original bundle in its local `backups/` directory and leaves the plugin settings unchanged. The backup directory is excluded from Git and from the public gist. Keep this backup for restoration; use this installer directory for one target vault.

```bash
# 指定目标 vault；只会修改该笔记库的 Terminal 插件运行文件
export OBSIDIAN_IME_VAULT='/path/to/your/vault'

# 写入持久补丁并保留原文件，不重启应用或 shell
python3 apply.py "$OBSIDIAN_IME_VAULT"

# 需要撤销时恢复原插件文件；运行中的热补丁在下次插件加载时移除
python3 apply.py "$OBSIDIAN_IME_VAULT" --restore
```

Writing the bundle alone does not hot-patch existing sessions. Use the console steps above for immediate effect; the modified bundle will also install the patch on the next normal plugin load. Plugin upgrades can overwrite it, and the installer intentionally refuses other plugin versions because the bundled entry point and private APIs may change. Restoration also requires Terminal 3.30.0; do not restore an old bundle over a newer release.

## Verification and limits

Paste `verify-in-obsidian.js` into the Developer Tools console, then run:

```javascript
await testTerminalImeFix(imeTerminals[0].constructor);
```

The harness opens an offscreen xterm.js object without a PTY and disposes it afterward. It does not send test characters to the real shell. Before the patch, four Chinese punctuation checks and cursor synchronization failed. After patching, all 14 event-level checks passed: Chinese comma/period/question/exclamation, English punctuation, shell pipe, ASCII letter, Enter, Ctrl+C, left arrow, custom shortcut behavior and invocation, Chinese composition exactly once, and immediate composition cursor alignment. The interactive typing fix was also confirmed by the affected user; physical-key testing is separate from the synthetic checks.

No claim is made about upstream master, iOS, Windows/Linux, other IMEs, every keyboard layout, emoji/dead-key input, or all intermittent TUI cursor faults. The cursor check verifies immediate composition placement, not every reported cursor symptom.

## Related upstream work

- [xterm.js #4486](https://github.com/xtermjs/xterm.js/issues/4486): third-party Chinese IME punctuation on macOS.
- [xterm.js PR #5614](https://github.com/xtermjs/xterm.js/pull/5614): Safari input-event acceptance and pending-composition handling. That proposal changes a later stage than the early-keydown cancellation observed here; this workaround is not a test of that PR.
- [xterm.js PR #5759](https://github.com/xtermjs/xterm.js/pull/5759): merged composition-start cursor synchronization used above.
