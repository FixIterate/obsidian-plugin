'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {
  normalizeSettings, applyAppearanceClasses, APPEARANCE_CLASSES, MODE_BODY_CLASS,
} = require('./main.js');

function documentWithClasses(...initial) {
  const classes = new Set(initial);
  return {
    classes,
    body: {
      classList: {
        toggle(name, enabled) {
          if (enabled) classes.add(name);
          else classes.delete(name);
        },
      },
    },
  };
}

test('升级旧设置时保留文字高亮模式，并启用新增外观功能', () => {
  assert.deepEqual(normalizeSettings({ mode: 'foreground' }), {
    mode: 'foreground', markdownStyle: true, mermaidFit: true, metadataLayout: true,
  });
});

test('显式关闭的功能不会在重新加载设置时被默认值覆盖', () => {
  assert.deepEqual(normalizeSettings({ markdownStyle: false, mermaidFit: false, metadataLayout: false }), {
    mode: 'background', markdownStyle: false, mermaidFit: false, metadataLayout: false,
  });
});

test('损坏或不完整的持久化设置回退到有效值', () => {
  for (const saved of [null, undefined, 'invalid', { mode: 'bad', markdownStyle: 'false', mermaidFit: 0, metadataLayout: 'false' }]) {
    assert.deepEqual(normalizeSettings(saved), {
      mode: 'background', markdownStyle: true, mermaidFit: true, metadataLayout: true,
    });
  }
});

test('Markdown、Mermaid 与元数据开关独立，卸载只移除插件自己的类', () => {
  const doc = documentWithClasses('theme-dark', 'other-plugin');
  applyAppearanceClasses(normalizeSettings({ markdownStyle: false }), doc);
  assert.ok(!doc.classes.has(APPEARANCE_CLASSES.markdownStyle));
  assert.ok(doc.classes.has(APPEARANCE_CLASSES.mermaidFit));
  assert.ok(doc.classes.has(APPEARANCE_CLASSES.metadataLayout));
  applyAppearanceClasses(normalizeSettings({ mermaidFit: false, metadataLayout: false }), doc);
  assert.ok(!doc.classes.has(APPEARANCE_CLASSES.metadataLayout));
  assert.ok(doc.classes.has(APPEARANCE_CLASSES.markdownStyle));
  assert.ok(!doc.classes.has(APPEARANCE_CLASSES.mermaidFit));
  applyAppearanceClasses(normalizeSettings({}), doc, false);
  assert.deepEqual([...doc.classes], ['theme-dark', 'other-plugin']);
});

test('加载、保存和卸载同步所有窗口，关闭窗口后释放引用', async () => {
  const main = documentWithClasses('theme-dark');
  const existing = documentWithClasses('theme-light');
  const added = documentWithClasses('theme-dark');
  const handlers = new Map();
  const writes = [];
  const app = {
    workspace: {
      iterateAllLeaves(callback) {
        callback({ containerEl: { ownerDocument: main } });
        callback({ containerEl: { ownerDocument: existing } });
      },
      on(name, callback) { handlers.set(name, callback); return { name }; },
    },
  };
  class Plugin {
    constructor(app) { this.app = app; }
    async loadData() { return { mode: 'foreground' }; }
    async saveData(settings) { writes.push({ ...settings }); }
    registerEvent() {}
    registerMarkdownPostProcessor() {}
    addSettingTab() {}
  }
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('./main.js'), 'utf8'), {
    module,
    exports: module.exports,
    document: main,
    require(name) {
      if (name === 'obsidian') return { Plugin, PluginSettingTab: class {} };
      throw new Error(`Unavailable in lifecycle test: ${name}`);
    },
  });
  const plugin = new module.exports(app);
  await plugin.onload();
  for (const doc of [main, existing]) {
    assert.ok(doc.classes.has(APPEARANCE_CLASSES.markdownStyle));
    assert.ok(doc.classes.has(MODE_BODY_CLASS));
  }
  handlers.get('window-open')({}, { document: added });
  assert.ok(added.classes.has(APPEARANCE_CLASSES.mermaidFit));
  plugin.settings.markdownStyle = false;
  plugin.settings.metadataLayout = false;
  plugin.settings.mode = 'background';
  await plugin.saveSettings();
  for (const doc of [main, existing, added]) {
    assert.ok(!doc.classes.has(APPEARANCE_CLASSES.markdownStyle));
    assert.ok(!doc.classes.has(MODE_BODY_CLASS));
    assert.ok(!doc.classes.has(APPEARANCE_CLASSES.metadataLayout));
    assert.ok(doc.classes.has(APPEARANCE_CLASSES.mermaidFit));
  }
  assert.equal(writes[0].markdownStyle, false);
  handlers.get('window-close')({}, { document: added });
  assert.ok(!plugin.documents.has(added));
  assert.deepEqual([...added.classes], ['theme-dark']);
  plugin.onunload();
  assert.equal(plugin.documents.size, 0);
  assert.deepEqual([...main.classes], ['theme-dark']);
  assert.deepEqual([...existing.classes], ['theme-light']);
});
