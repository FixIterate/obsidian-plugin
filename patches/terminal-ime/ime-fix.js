/* Local compatibility fix for Terminal 3.30.0 / xterm.js on macOS. */
function installTerminalImeFix(Terminal, existingTerminals = []) {
  const marker = '__obsidianMacImeFix';
  const pending = '__obsidianMacImePending';
  const isMac = typeof process !== 'undefined' ? process.platform === 'darwin' :
    /Mac/.test(navigator.platform);
  const sample = existingTerminals[0] || new Terminal();
  const proto = Object.getPrototypeOf(sample._core);
  if (!existingTerminals.length) sample.dispose();

  function syncComposition(terminal) {
    const core = terminal._core;
    const helper = core._compositionHelper;
    if (!helper || helper[marker]) return;
    const start = helper.compositionstart;
    helper.compositionstart = function (...args) {
      core._syncTextArea();
      const result = start.apply(this, args);
      this.updateCompositionElements();
      return result;
    };
    helper[marker] = true;
  }

  if (!proto[marker]) {
    const down = proto._keyDown;
    const press = proto._keyPress;
    const input = proto._inputEvent;
    const up = proto._keyUp;
    proto._keyDown = function (event) {
      this[pending] = false;
      const helper = this._compositionHelper;
      // Let the IME/browser commit punctuation before sending bytes to the PTY.
      if (isMac && !this.options.screenReaderMode &&
          !event.ctrlKey && !event.altKey && !event.metaKey &&
          !event.isComposing && event.keyCode !== 229 &&
          !helper?.isComposing && !helper?._isSendingComposition &&
          /^[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]$/.test(event.key)) {
        this._keyDownHandled = false;
        this._keyDownSeen = true;
        if (this._customKeyEventHandler?.(event) === false) return false;
        this[pending] = true;
        return true;
      }
      return down.call(this, event);
    };
    proto._keyPress = function (event) {
      if (this[pending] && !event.ctrlKey && !event.altKey && !event.metaKey) {
        this._keyPressHandled = false;
        return true;
      }
      return press.call(this, event);
    };
    proto._inputEvent = function (event) {
      if (this[pending] && event.inputType === 'insertText' && event.data &&
          !event.isComposing && !this._compositionHelper?.isComposing) {
        this[pending] = false;
        this._unprocessedDeadKey = false;
        this._showCursor();
        this.coreService.triggerDataEvent(event.data, true);
        return true;
      }
      return input.call(this, event);
    };
    proto._keyUp = function (event) {
      this[pending] = false;
      return up.call(this, event);
    };
    const open = Terminal.prototype.open;
    Terminal.prototype.open = function (...args) {
      const result = open.apply(this, args);
      syncComposition(this);
      return result;
    };
    proto[marker] = true;
  }
  existingTerminals.forEach(syncComposition);
  return { installed: true, existingTerminals: existingTerminals.length };
}
