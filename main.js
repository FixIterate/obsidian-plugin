'use strict';

// ---------------------------------------------------------------------------
// 纯逻辑部分:不依赖 Obsidian API,可在 `node --test` 下独立验证。
// ---------------------------------------------------------------------------

// @提及的结束边界:空格类字符、常见中英文标点、换行。
// 不在此类中出现的字符都会被继续吃进人名里(例如中文人名内部一般没有标点)。
const STOP_CHAR_CLASS =
  '\\s' + // 所有空白(含中文全角空格 U+3000)、换行、制表符
  ',.!?;:' + // 英文标点
  '，。！？；：、' + // 中文标点(顿号用于并列多个提及,如 @王五、@赵六)
  '"\'“”‘’' + // 直引号 + 中文弯引号
  '（）()【】\\[\\]《》「」『』' + // 中英文括号/书名号
  '～~`<>{}|#*_'; // 波浪号、反引号、尖括号等常见 Markdown/文本符号

// 负向后瞻 (?<![\w.+-]) 用来排除邮箱本地部分紧贴 @ 的情况,
// 例如 "wang@example.com" 中 "wang" 紧贴 @,不满足"前面是边界字符"的提及语义。
const MENTION_RE = new RegExp(`(?<![\\w.+-])@([^${STOP_CHAR_CLASS}]+)`, 'g');

/**
 * 从纯文本中提取所有 @提及。
 * @param {string} text
 * @returns {{start:number, end:number, full:string, name:string}[]}
 */
function extractMentions(text) {
  const results = [];
  MENTION_RE.lastIndex = 0;
  let match;
  while ((match = MENTION_RE.exec(text)) !== null) {
    const [full, name] = match;
    results.push({
      start: match.index,
      end: match.index + full.length,
      full,
      name,
    });
  }
  return results;
}

// 32 位字符串哈希(djb2 变体),仅用于确定性地把名字映射到色相,无安全性要求。
function hashString(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

const HIGHLIGHT_MODES = { BACKGROUND: 'background', FOREGROUND: 'foreground' };
const DEFAULT_SETTINGS = {
  mode: HIGHLIGHT_MODES.BACKGROUND,
  markdownStyle: true,
  mermaidFit: true,
  metadataLayout: true,
};

const APPEARANCE_CLASSES = {
  active: 'obsidian-plugin-active',
  markdownStyle: 'obsidian-plugin-markdown',
  mermaidFit: 'obsidian-plugin-mermaid',
  metadataLayout: 'obsidian-plugin-metadata',
};

function normalizeSettings(saved) {
  const data = saved && typeof saved === 'object' ? saved : {};
  return {
    mode: data.mode === HIGHLIGHT_MODES.FOREGROUND
      ? HIGHLIGHT_MODES.FOREGROUND : HIGHLIGHT_MODES.BACKGROUND,
    markdownStyle: typeof data.markdownStyle === 'boolean'
      ? data.markdownStyle : DEFAULT_SETTINGS.markdownStyle,
    mermaidFit: typeof data.mermaidFit === 'boolean'
      ? data.mermaidFit : DEFAULT_SETTINGS.mermaidFit,
    metadataLayout: typeof data.metadataLayout === 'boolean'
      ? data.metadataLayout : DEFAULT_SETTINGS.metadataLayout,
  };
}

function applyAppearanceClasses(settings, doc, enabled = true) {
  if (!doc || !doc.body) return;
  for (const [key, name] of Object.entries(APPEARANCE_CLASSES)) {
    doc.body.classList.toggle(name, enabled && (key === 'active' || settings[key]));
  }
}

// 切换高亮方式时,在 <body> 上加/去掉这个 class,由 styles.css 里的规则决定
// "背景高亮"还是"文字变色"具体怎么画。
//
// 为什么颜色的"模式判断"不能像色相一样直接烤进每次渲染生成的内联样式里:
// Obsidian 的 Live Preview 里,光标所在行由我们的 CM6 装饰器实时渲染,
// 但离光标较远的段落会被 Obsidian 复用"阅读视图"式的 post-processor 渲染
// 成局部 widget 并缓存在编辑器状态里——这些缓存不会因为插件设置变化而自动
// 失效,只有用户真正编辑到那段文字时才会重新渲染。如果"背景 or 文字"这个
// 决定写死在每次渲染产出的内联样式字符串里,新旧两种渲染时机的内联样式就
// 会永久不一致,表现为"光标所在行是对的,其它段落是旧的"。
// 把这个决定移交给 CSS(靠 body class 级联),不管某个 <span> 是刚渲染的
// 还是缓存了很久的,只要它还在 DOM 里,class 切换的瞬间全部一起重新绘制,
// 不存在"要不要刷新缓存"这件事。
const MODE_BODY_CLASS = 'at-mention-mode-foreground';

/**
 * 根据名字确定性地计算色相,写成可直接赋给 style 属性的 CSS 自定义属性声明。
 * 色相只由名字决定,和高亮模式、主题深浅都无关,所以永远不需要因为设置变化
 * 或主题切换而重新计算——天然规避了上面说的缓存不一致问题。
 * @param {string} name
 * @returns {string}
 */
function mentionHueStyle(name) {
  const hue = hashString(name) % 360;
  return `--at-mention-hue: ${hue};`;
}

/**
 * 把当前高亮模式同步到 <body> 的 class 上,styles.css 里的规则据此渲染。
 * 接受可注入的 doc 对象是为了能在 `node --test` 下用假对象验证。
 * @param {'background'|'foreground'} mode
 * @param {{body: {classList: {toggle(cls: string, force: boolean): void}}}} doc
 */
function applyMentionModeClass(mode, doc) {
  if (!doc || !doc.body || !doc.body.classList) return;
  doc.body.classList.toggle(MODE_BODY_CLASS, mode === HIGHLIGHT_MODES.FOREGROUND);
}

// ---------------------------------------------------------------------------
// 编辑视图(Live Preview)专用:排除区间检测。
// Reading View 靠渲染后的真实 DOM(closest('code, pre'))排除代码/frontmatter,
// 但编辑态看到的是原始 Markdown 源文本,还没有 DOM,因此需要对 CommonMark 的
// frontmatter / 围栏代码块 / 行内代码语法做一次忠实的轻量重建,而不是猜测
// Obsidian 内部 CM6 语法树的节点命名(未公开、可能随版本变化)。
// ---------------------------------------------------------------------------

/**
 * 文档开头的 frontmatter 区间(含首尾 --- 分隔行)。
 * 只有当文档第一行恰好是 "---" 且能找到下一个恰好是 "---" 的行时才成立;
 * 找不到闭合分隔符视为不是合法 frontmatter(与 Obsidian 自身解析行为一致)。
 * @param {string} text
 * @returns {[number, number] | null}
 */
function findFrontmatterRange(text) {
  if (!/^---\r?\n/.test(text)) return null;
  const closeMatch = /\r?\n(---)[ \t]*(?:\r?\n|$)/.exec(text.slice(3));
  if (!closeMatch) return null;
  const end = 3 + closeMatch.index + closeMatch[0].indexOf(closeMatch[1]) + closeMatch[1].length;
  return [0, end];
}

/**
 * 围栏代码块(```...``` 或 ~~~...~~~)区间列表。
 * 未闭合的围栏视为一直延伸到文档末尾。
 * @param {string} text
 * @returns {[number, number][]}
 */
function findFencedCodeRanges(text) {
  const ranges = [];
  const lines = text.split('\n');
  let offset = 0;
  let openFence = null;

  for (const line of lines) {
    const lineStart = offset;
    const lineEnd = offset + line.length;
    const trimmedLeading = line.replace(/^ {0,3}/, '');
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmedLeading);

    if (openFence) {
      if (fenceMatch && fenceMatch[1][0] === openFence.char && fenceMatch[1].length >= openFence.len) {
        ranges.push([openFence.start, lineEnd]);
        openFence = null;
      }
    } else if (fenceMatch) {
      openFence = { char: fenceMatch[1][0], len: fenceMatch[1].length, start: lineStart };
    }

    offset = lineEnd + 1; // +1 跳过被 split 吃掉的换行符
  }

  if (openFence) {
    ranges.push([openFence.start, text.length]);
  }

  return ranges;
}

/**
 * 行内代码(反引号包裹)区间列表。
 * 简化为不跨行匹配(CommonMark 允许跨行,但笔记场景下行内代码跨行极罕见,
 * 这是一个记录在案的已知简化,而非掩盖行为的臆测)。
 * @param {string} text
 * @returns {[number, number][]}
 */
function findInlineCodeRanges(text) {
  const ranges = [];
  const re = /(`+)((?:(?!\1)[^\n])*?)\1/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    ranges.push([match.index, match.index + match[0].length]);
  }
  return ranges;
}

/**
 * 汇总所有需要排除的区间:frontmatter + 围栏代码块 + 行内代码。
 * @param {string} text
 * @returns {[number, number][]}
 */
function computeExcludedRanges(text) {
  const ranges = [...findFencedCodeRanges(text), ...findInlineCodeRanges(text)];
  const frontmatterRange = findFrontmatterRange(text);
  if (frontmatterRange) ranges.push(frontmatterRange);
  return ranges;
}

function rangesOverlap(a, b) {
  return a[0] < b[1] && b[0] < a[1];
}

/**
 * 过滤掉落在排除区间内的提及。
 * @param {{start:number, end:number}[]} mentions
 * @param {[number, number][]} excludedRanges
 */
function filterMentionsOutsideExcluded(mentions, excludedRanges) {
  return mentions.filter(
    (m) => !excludedRanges.some((r) => rangesOverlap([m.start, m.end], r))
  );
}

// ---------------------------------------------------------------------------
// DOM 胶水部分:只在真实浏览器/Electron 渲染进程里跑,依赖 document/NodeFilter。
// ---------------------------------------------------------------------------

// 需要跳过的祖先节点:代码块/行内代码。
// frontmatter 属性区在阅读视图里由单独的 UI 渲染,不会作为文本节点传入
// registerMarkdownPostProcessor 的 el 参数,因此天然被排除,无需额外判断。
function isInsideCode(node) {
  const el = node.parentElement;
  return !!(el && el.closest('code, pre'));
}

function highlightMentionsInElement(rootEl) {
  const doc = rootEl.ownerDocument;
  const walker = doc.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (isInsideCode(node)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes = [];
  let current;
  while ((current = walker.nextNode())) {
    textNodes.push(current);
  }

  for (const node of textNodes) {
    const text = node.nodeValue;
    const mentions = extractMentions(text);
    if (mentions.length === 0) continue;

    const frag = doc.createDocumentFragment();
    let cursor = 0;
    for (const mention of mentions) {
      if (mention.start > cursor) {
        frag.appendChild(doc.createTextNode(text.slice(cursor, mention.start)));
      }
      const span = doc.createElement('span');
      span.className = 'at-mention-highlight';
      span.textContent = mention.full;
      span.setAttribute('style', mentionHueStyle(mention.name));
      frag.appendChild(span);
      cursor = mention.end;
    }
    if (cursor < text.length) {
      frag.appendChild(doc.createTextNode(text.slice(cursor)));
    }
    node.parentNode.replaceChild(frag, node);
  }
}

// ---------------------------------------------------------------------------
// Live Preview(编辑视图)专用:基于 CodeMirror 6 的装饰器扩展。
// @codemirror/view 与 @codemirror/state 由 Obsidian 自身在 require 白名单
// 中提供(和 'obsidian' 一样,不需要打包),同样用 try/catch 探测环境,
// 使 main.js 在 `node --test` 下依旧可以被安全 require。
// ---------------------------------------------------------------------------
let CMView = null;
try {
  CMView = require('@codemirror/view');
} catch (err) {
  CMView = null;
}

function computeMentionDecorations(view) {
  const { Decoration } = CMView;
  const text = view.state.doc.toString();
  const excluded = computeExcludedRanges(text);
  const mentions = filterMentionsOutsideExcluded(extractMentions(text), excluded);

  const decorations = mentions.map((m) =>
    Decoration.mark({
      class: 'at-mention-highlight',
      attributes: {
        style: mentionHueStyle(m.name),
      },
    }).range(m.start, m.end)
  );

  return Decoration.set(decorations, true);
}

function buildMentionEditorExtension() {
  const { ViewPlugin } = CMView;
  return ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.decorations = computeMentionDecorations(view);
      }
      update(update) {
        if (update.docChanged) {
          this.decorations = computeMentionDecorations(update.view);
        }
      }
    },
    {
      decorations: (pluginValue) => pluginValue.decorations,
    }
  );
}

// ---------------------------------------------------------------------------
// Obsidian 插件入口。
// 'obsidian' 模块只在 Obsidian 运行时环境中存在,在 `node --test` 下 require
// 会抛出 MODULE_NOT_FOUND——用 try/catch 探测环境,而不是伪造一个假的 Plugin
// 基类,这样这份 main.js 既是 Obsidian 加载的唯一文件,也能被单元测试直接
// require 到纯逻辑函数。
// ---------------------------------------------------------------------------
let ObsidianAPI = null;
try {
  ObsidianAPI = require('obsidian');
} catch (err) {
  ObsidianAPI = null;
}

let ObsidianPlugin;
if (ObsidianAPI) {
  const { Plugin, PluginSettingTab, Setting } = ObsidianAPI;

  class ObsidianPluginSettingTab extends PluginSettingTab {
    constructor(app, plugin) {
      super(app, plugin);
      this.plugin = plugin;
    }

    display() {
      const { containerEl } = this;
      containerEl.empty();
      containerEl.createEl('h2', { text: 'Markdown 与图表' });

      new Setting(containerEl)
        .setName('GitHub 风格 Markdown')
        .setDesc('统一正文、标题、表格、代码和明暗配色；字号沿用 Obsidian 外观设置，实时预览表格保留原生尺寸测量。')
        .addToggle((toggle) => toggle
          .setValue(this.plugin.settings.markdownStyle)
          .onChange(async (value) => {
            this.plugin.settings.markdownStyle = value;
            await this.plugin.saveSettings();
          }));

      new Setting(containerEl)
        .setName('Mermaid 自适应')
        .setDesc('按窗格宽度等比缩放图表，适配明暗主题并保留 Pele 缩放按钮。超宽图缩小后文字会变小。')
        .addToggle((toggle) => toggle
          .setValue(this.plugin.settings.mermaidFit)
          .onChange(async (value) => {
            this.plugin.settings.mermaidFit = value;
            await this.plugin.saveSettings();
          }));

      containerEl.createEl('p', {
        text: '样式不会消除实时预览滚动时的按需语法解析延迟。以阅读为主时，可按 ⌘E / Ctrl+E 切换阅读模式；插件不会更改默认打开模式。',
      });
      new Setting(containerEl)
        .setName('元数据双栏')
        .setDesc('笔记顶部属性以双栏展示，窄窗格自动切回单栏；适用于阅读和实时预览，保留原生编辑与折叠。')
        .addToggle((toggle) => toggle
          .setValue(this.plugin.settings.metadataLayout)
          .onChange(async (value) => {
            this.plugin.settings.metadataLayout = value;
            await this.plugin.saveSettings();
          }));

      containerEl.createEl('h2', { text: '@提及高亮' });

      new Setting(containerEl)
        .setName('高亮方式')
        .setDesc(
          '背景高亮:给 @人名 加一块半透明背景色。文字变色:不加背景,直接给文字本身染色(类似聊天软件的用户名配色)。'
        )
        .addDropdown((dropdown) => {
          dropdown
            .addOption(HIGHLIGHT_MODES.BACKGROUND, '背景高亮')
            .addOption(HIGHLIGHT_MODES.FOREGROUND, '文字变色')
            .setValue(this.plugin.settings.mode)
            .onChange(async (value) => {
              this.plugin.settings.mode = value;
              await this.plugin.saveSettings();
            });
        });
    }
  }

  ObsidianPlugin = class extends Plugin {
    async onload() {
      this.settings = normalizeSettings(await this.loadData());
      this.documents = new Set([document]);
      this.app.workspace.iterateAllLeaves((leaf) => {
        if (leaf.containerEl && leaf.containerEl.ownerDocument) {
          this.documents.add(leaf.containerEl.ownerDocument);
        }
      });
      this.applySettings();
      this.registerEvent(this.app.workspace.on('window-open', (_workspaceWindow, win) => {
        this.documents.add(win.document);
        this.applySettings();
      }));
      this.registerEvent(this.app.workspace.on('window-close', (_workspaceWindow, win) => {
        applyAppearanceClasses(this.settings, win.document, false);
        applyMentionModeClass(HIGHLIGHT_MODES.BACKGROUND, win.document);
        this.documents.delete(win.document);
      }));

      if (CMView) {
        this.registerEditorExtension(buildMentionEditorExtension());
      }

      this.registerMarkdownPostProcessor((el) => {
        highlightMentionsInElement(el);
      });

      this.addSettingTab(new ObsidianPluginSettingTab(this.app, this));
    }

    onunload() {
      for (const doc of this.documents || []) {
        applyMentionModeClass(HIGHLIGHT_MODES.BACKGROUND, doc);
        applyAppearanceClasses(this.settings, doc, false);
      }
      if (this.documents) this.documents.clear();
    }

    applySettings() {
      for (const doc of this.documents) {
        applyMentionModeClass(this.settings.mode, doc);
        applyAppearanceClasses(this.settings, doc);
      }
    }

    async saveSettings() {
      this.applySettings();
      await this.saveData(this.settings);
    }
  };
}

module.exports = ObsidianPlugin || {};
module.exports.extractMentions = extractMentions;
module.exports.mentionHueStyle = mentionHueStyle;
module.exports.applyMentionModeClass = applyMentionModeClass;
module.exports.MODE_BODY_CLASS = MODE_BODY_CLASS;
module.exports.HIGHLIGHT_MODES = HIGHLIGHT_MODES;
module.exports.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
module.exports.APPEARANCE_CLASSES = APPEARANCE_CLASSES;
module.exports.normalizeSettings = normalizeSettings;
module.exports.applyAppearanceClasses = applyAppearanceClasses;
module.exports.hashString = hashString;
module.exports.highlightMentionsInElement = highlightMentionsInElement;
module.exports.findFrontmatterRange = findFrontmatterRange;
module.exports.findFencedCodeRanges = findFencedCodeRanges;
module.exports.findInlineCodeRanges = findInlineCodeRanges;
module.exports.computeExcludedRanges = computeExcludedRanges;
module.exports.filterMentionsOutsideExcluded = filterMentionsOutsideExcluded;
