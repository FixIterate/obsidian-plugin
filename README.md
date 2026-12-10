# Obsidian Plugin

为 [Obsidian](https://obsidian.md/) 提供全局 Markdown 阅读样式、Mermaid 图表自适应、元数据双栏和 `@人名` 自动高亮。外观作用于当前 vault，支持明暗主题、阅读视图与实时预览。

## 功能与设置

| 功能 | 行为 | 默认设置 |
| --- | --- | --- |
| GitHub 风格 Markdown | 统一正文、标题、表格、代码、引用和明暗配色；字号沿用 Obsidian 外观设置 | 开启，可独立关闭 |
| Mermaid 自适应 | 图表按窗格宽度适配，保持比例；Pele 图表保留放大和重置按钮，避免重复反色 | 开启，可独立关闭 |
| 元数据双栏 | 笔记顶部属性按原顺序从左到右排列；属性区可用宽度达到 600px 时显示两栏，窄窗格自动单栏 | 开启，可独立关闭 |
| @提及高亮 | 按人名确定颜色；支持背景高亮或文字变色，同名颜色一致 | 背景高亮；保留已有设置 |

设置入口：**设置 → 第三方插件 → Obsidian Plugin**。修改开关后，已渲染的内容通过 CSS 类立即更新，不遍历重写整篇笔记。主窗口和弹出窗口同步设置；停用插件时清理其外观类。

插件不更改默认打开模式，也不改写 Markdown 正文。实时预览表格使用 Obsidian 原生列宽和占位尺寸测量；阅读视图表格使用全宽布局。

元数据样式只作用于笔记顶部属性，支持阅读视图与实时预览，保留属性编辑、折叠和 Pretty Properties 的隐藏规则；侧栏属性面板及源码模式 YAML 沿用原生显示。关闭“元数据双栏”即可恢复主题布局。

## Mermaid 与渲染边界

使用标准的 `mermaid` 围栏代码块，无需逐篇设置。可直接打开 [预览样例](examples/preview.md) 验证流程图、时序图、类图、状态图、饼图和甘特图。

- 自适应会缩小超宽图，文字可能变小；使用图表内置的放大和重置按钮查看细节。
- 当前版本要求 **Obsidian 1.15.1 或更高版本，仅桌面端**。实际应用内验证基线为 1.15.1；后续版本仍需按其渲染器行为检查。
- 外观接近 GitHub，不保证 Markdown 扩展语法或图表布局与 [GitHub 的图表渲染](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) 完全一致。
- CSS 不会消除实时预览滚动时的按需语法解析和组件创建延迟。阅读较长笔记时，可按 `⌘E`（macOS）或 `Ctrl+E` 切换阅读视图；大文档仍可能发生布局修正。参见 [Obsidian 视图与编辑模式](https://obsidian.md/help/edit-and-read)。

## @提及规则

识别正文中的 `@人名`，到空格、常见中英文标点或换行结束。自动排除邮箱地址（如 `wang@example.com`）、代码块、行内代码与 frontmatter 属性区。

`@赵六都要参加` 会被识别为一个完整提及；请在姓名后加空格或标点，例如 `@赵六，请参加`。实时预览的行内代码排除逻辑按单行匹配，不覆盖 CommonMark 的跨行行内代码情况。

## 安装与升级

仓库已由 `FixIterate/at-mention-highlight` 更名为 `FixIterate/obsidian-plugin`。**插件 ID 保留 `at-mention-highlight`**，以沿用已有安装目录、启用状态和 `data.json` 配置。请勿同时安装两个不同 ID 的副本。

### 从源码手动安装

该仓库直接维护可运行的 `main.js`、`styles.css`、`manifest.json`，无需构建和安装 Node 依赖。

```bash
# 从 GitHub 下载源码到本地，会创建 obsidian-plugin 目录
git clone https://github.com/FixIterate/obsidian-plugin.git

# 指定目标 vault；请将路径替换为自己的笔记库路径
export OBSIDIAN_PLUGIN_VAULT="/path/to/your/vault"

# 创建安装目录并覆盖三个插件运行文件，保留已有 data.json 配置
mkdir -p "$OBSIDIAN_PLUGIN_VAULT/.obsidian/plugins/at-mention-highlight"
cp obsidian-plugin/main.js obsidian-plugin/styles.css obsidian-plugin/manifest.json \
  "$OBSIDIAN_PLUGIN_VAULT/.obsidian/plugins/at-mention-highlight/"
```

复制后，在 Obsidian 中停用并重新启用此插件，确认名称显示为 **Obsidian Plugin**。首次安装则在第三方插件列表中启用。更新到此版本时，新外观开关默认开启；已有的文字变色设置会保留。

如果此前使用了本次功能的独立 CSS 片段 `github-readable`，迁移后请在 **设置 → 外观 → CSS 代码片段** 关闭它，否则关闭插件内的外观开关时，片段仍会继续生效。相关机制见 [官方 CSS 片段文档](https://obsidian.md/help/snippets)。

### 通过 BRAT 安装已发布版本

安装并启用 [BRAT](https://github.com/TfTHacker/obsidian42-brat)，在其设置中选择 **Add Beta plugin**，填写 `FixIterate/obsidian-plugin`。BRAT 安装 GitHub Release 的文件；若最新 Release 仍是 1.3.0，它只包含旧的提及功能，需要使用上述源码方式安装当前改动。

## 开发与验证

Terminal 3.30.0 在 macOS 微信输入法下的中文标点与输入光标补丁维护在 [patches/terminal-ime](patches/terminal-ime/README.md)。这是单独安装的兼容补丁，包含热应用、持久化、恢复和应用内验证入口；安装本仓库主插件不会自动修改 Terminal。

```bash
# 仅检查插件 JavaScript 语法，不修改任何文件
node --check main.js

# 使用 Node 内置测试运行器验证提及解析、设置迁移、独立外观开关和窗口生命周期
node --test
```

GitHub Actions 执行相同检查。自动化测试覆盖旧设置迁移、独立开关、弹出窗口同步与卸载清理；实际显示还需在 Obsidian 中打开样例，检查以下操作：

1. 在明暗主题下，分别使用阅读视图和实时预览。
2. 改变窗格宽度，确认图表保持比例且不出现水平溢出。
3. 对超宽图执行放大和重置，检查按钮图标仍保持原尺寸。
4. 分别关闭 Markdown 与 Mermaid 开关，确认另一项仍生效；两项关闭后回到主题原生显示。
5. 在弹出窗口中修改设置，再停用插件，确认没有残留外观类。

元数据验收：调整单个窗格宽度，检查双栏/单栏切换、长值和标签换行、折叠与展开；单独关闭元数据开关后，其余外观功能应保留。
