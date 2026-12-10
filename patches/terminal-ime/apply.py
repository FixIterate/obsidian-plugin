"""Install or restore the local Terminal 3.30.0 IME fix."""
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('vault', type=Path, help='Vault directory; modifies only Terminal main.js')
parser.add_argument('--restore', action='store_true', help='Restore the saved original bundle; takes effect on next plugin load')
args = parser.parse_args()
project = Path(__file__).resolve().parent
plugin = args.vault / '.obsidian/plugins/terminal'
manifest = json.loads((plugin / 'manifest.json').read_text())
if manifest.get('id') != 'terminal' or manifest.get('version') != '3.30.0':
    parser.error('This patch supports Terminal 3.30.0 only; review before applying to another version.')
target = plugin / 'main.js'
backup = project / 'backups/main-3.30.0.original.js'
marker = '// BEGIN LOCAL MACOS IME FIX'
source = target.read_text()
if args.restore:
    if marker not in source:
        parser.error('No local IME patch found; leaving bundle unchanged.')
    target.write_bytes(backup.read_bytes())
    print('Restored original bundle; running sessions are unchanged until next plugin load.')
elif marker in source:
    print('Patch already installed; bundle unchanged.')
else:
    if '"@xterm/xterm":()=>jv()' not in source:
        parser.error('Bundled xterm entry changed; leaving bundle unchanged.')
    backup.parent.mkdir(exist_ok=True)
    if backup.exists() and backup.read_bytes() != target.read_bytes():
        parser.error('Existing backup differs from the current original; leaving both unchanged.')
    if not backup.exists():
        backup.write_bytes(target.read_bytes())
    patch = (project / 'ime-fix.js').read_text()
    target.write_text(source + '\n' + marker + '\n' + patch +
                      '\ninstallTerminalImeFix(jv().Terminal);\n// END LOCAL MACOS IME FIX\n')
    print(f'Patched {target}; original saved at {backup}')
