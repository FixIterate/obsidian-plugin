async function testTerminalImeFix(Terminal) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:400px';
  document.body.appendChild(host);
  const terminal = new Terminal({ cols: 80, rows: 20, allowProposedApi: true });
  terminal.open(host);
  const core = terminal._core;
  let data = '';
  terminal.onData(value => { data += value; });
  const results = [];
  function key(key, keyCode, committed, modifiers = {}) {
    data = '';
    const props = { key, keyCode, which: keyCode, bubbles: true, cancelable: true, ...modifiers };
    const down = new KeyboardEvent('keydown', props);
    core._keyDown(down);
    if (!down.defaultPrevented && committed) {
      const press = new KeyboardEvent('keypress', {
        ...props, charCode: key.charCodeAt(0), which: key.charCodeAt(0)
      });
      core._keyPress(press);
      if (!press.defaultPrevented) {
        terminal.textarea.value += committed;
        core._inputEvent(new InputEvent('input', {
          data: committed, inputType: 'insertText', composed: true,
          bubbles: true, cancelable: false
        }));
      }
    }
    // Avoid focus changes: _keyUp normally focuses the terminal.
    const focus = core.focus;
    core.focus = () => {};
    try { core._keyUp(new KeyboardEvent('keyup', props)); }
    finally { core.focus = focus; }
    return data;
  }
  function check(name, actual, expected) {
    results.push({ name, pass: actual === expected, actual, expected });
  }
  try {
    check('Chinese comma', key(',', 188, '，'), '，');
    check('Chinese period', key('.', 190, '。'), '。');
    check('Chinese question mark', key('?', 191, '？', { shiftKey: true }), '？');
    check('Chinese exclamation mark', key('!', 49, '！', { shiftKey: true }), '！');
    check('English punctuation', key(',', 188, ','), ',');
    check('Shell pipe', key('|', 220, '|', { shiftKey: true }), '|');
    check('ASCII letter', key('a', 65, 'a'), 'a');
    check('Enter', key('Enter', 13), '\r');
    check('Ctrl+C', key('c', 67, null, { ctrlKey: true }), '\x03');
    check('Arrow left', key('ArrowLeft', 37), '\x1b[D');
    let mapped = 0;
    terminal.attachCustomKeyEventHandler(event => {
      if (event.key === ';') { mapped++; event.preventDefault(); return false; }
      return true;
    });
    check('Custom shortcut', key(';', 186, ';'), '');
    check('Custom shortcut called', mapped > 0, true);
    terminal.attachCustomKeyEventHandler(() => true);
    data = '';
    terminal.textarea.value = '';
    terminal.textarea.dispatchEvent(new CompositionEvent('compositionstart'));
    terminal.textarea.value = '中文';
    terminal.textarea.dispatchEvent(new CompositionEvent('compositionupdate', { data: '中文' }));
    await new Promise(resolve => setTimeout(resolve, 5));
    terminal.textarea.dispatchEvent(new CompositionEvent('compositionend', { data: '中文' }));
    await new Promise(resolve => setTimeout(resolve, 5));
    check('Chinese composition exactly once', data, '中文');
    // Cursor moved after last render: composition must use the new column immediately.
    core._bufferService.buffer.x = 3;
    core._bufferService.buffer.y = 0;
    terminal.textarea.style.left = '999px';
    terminal.textarea.dispatchEvent(new CompositionEvent('compositionstart'));
    check('Composition follows cursor',
      Math.abs(parseFloat(terminal.textarea.style.left) -
        3 * core._renderService.dimensions.css.cell.width) < 0.01, true);
    terminal.textarea.dispatchEvent(new CompositionEvent('compositionend'));
    await new Promise(resolve => setTimeout(resolve, 5));
    return { passed: results.filter(r => r.pass).length, total: results.length, results };
  } finally {
    terminal.dispose();
    host.remove();
  }
}
