'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractMentions,
  mentionHueStyle,
  applyMentionModeClass,
  MODE_BODY_CLASS,
  HIGHLIGHT_MODES,
  findFrontmatterRange,
  findFencedCodeRanges,
  findInlineCodeRanges,
  computeExcludedRanges,
  filterMentionsOutsideExcluded,
} = require('./main.js');

test('基本匹配:空格结束', () => {
  const result = extractMentions('会议纪要 @张三 请跟进');
  assert.equal(result.length, 1);
  assert.equal(result[0].name, '张三');
  assert.equal(result[0].full, '@张三');
});

test('中文逗号结束', () => {
  const result = extractMentions('@张三,请查收');
  assert.equal(result.length, 1);
  assert.equal(result[0].name, '张三');
});

test('中文句号结束', () => {
  const result = extractMentions('请联系@李四。谢谢');
  assert.equal(result.length, 1);
  assert.equal(result[0].name, '李四');
});

test('中文顿号结束', () => {
  const result = extractMentions('@王五、@赵六 都要参加');
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((m) => m.name), ['王五', '赵六']);
});

test('已知限制:提及后若无任何空格/标点分隔,会把后续中文一并吃进人名(纯标点分词无法识别中文姓名边界,需使用者在提及后加空格/标点)', () => {
  const result = extractMentions('@赵六都要参加');
  assert.equal(result.length, 1);
  assert.equal(result[0].name, '赵六都要参加');
});

test('换行结束', () => {
  const result = extractMentions('@孙七\n下一行内容');
  assert.equal(result.length, 1);
  assert.equal(result[0].name, '孙七');
});

test('英文标点结束', () => {
  const result = extractMentions('cc: @Alice, @Bob; done.');
  assert.deepEqual(result.map((m) => m.name), ['Alice', 'Bob']);
});

test('排除邮箱地址', () => {
  const result = extractMentions('联系 wang@example.com 处理这个问题');
  assert.equal(result.length, 0);
});

test('排除邮箱地址,但同一行里真实提及仍要识别', () => {
  const result = extractMentions('wang@example.com 抄送给 @张三');
  assert.equal(result.length, 1);
  assert.equal(result[0].name, '张三');
});

test('@后紧跟空格不产生空提及', () => {
  const result = extractMentions('请看 @ 这里');
  assert.equal(result.length, 0);
});

test('同一行多个提及互不影响', () => {
  const result = extractMentions('@张三 和 @李四 一起开会');
  assert.deepEqual(result.map((m) => m.name), ['张三', '李四']);
});

test('匹配位置(start/end)正确,便于后续按索引切分文本', () => {
  const text = '前缀 @张三 后缀';
  const result = extractMentions(text);
  const m = result[0];
  assert.equal(text.slice(m.start, m.end), '@张三');
});

test('色相计算具有确定性:同名字多次调用结果一致', () => {
  const s1 = mentionHueStyle('张三');
  const s2 = mentionHueStyle('张三');
  assert.equal(s1, s2);
});

test('色相计算产出合法的 CSS 自定义属性声明,色相在 0-359 范围', () => {
  const style = mentionHueStyle('李四');
  const match = /^--at-mention-hue:\s*(\d+);$/.exec(style);
  assert.ok(match, `样式不符: ${style}`);
  const hue = Number(match[1]);
  assert.ok(hue >= 0 && hue < 360);
});

test('不同名字大概率产生不同色相(非哈希碰撞用例)', () => {
  const s1 = mentionHueStyle('张三');
  const s2 = mentionHueStyle('李四');
  assert.notEqual(s1, s2);
});

test('applyMentionModeClass:切到文字变色模式时,给 body 加上对应 class', () => {
  const classes = new Set();
  const fakeDoc = {
    body: {
      classList: {
        toggle: (cls, force) => {
          if (force) classes.add(cls);
          else classes.delete(cls);
        },
      },
    },
  };
  applyMentionModeClass(HIGHLIGHT_MODES.FOREGROUND, fakeDoc);
  assert.ok(classes.has(MODE_BODY_CLASS));
});

test('applyMentionModeClass:切回背景高亮模式时,移除 body 上的 class', () => {
  const classes = new Set([MODE_BODY_CLASS]);
  const fakeDoc = {
    body: {
      classList: {
        toggle: (cls, force) => {
          if (force) classes.add(cls);
          else classes.delete(cls);
        },
      },
    },
  };
  applyMentionModeClass(HIGHLIGHT_MODES.BACKGROUND, fakeDoc);
  assert.ok(!classes.has(MODE_BODY_CLASS));
});

// ---------------------------------------------------------------------------
// 编辑视图(Live Preview)专用:排除区间检测——frontmatter / 围栏代码块 / 行内代码。
// Reading View 靠渲染后的真实 DOM(closest('code, pre'))做排除,
// 但编辑态看到的是原始 Markdown 源文本,没有 DOM,必须对语法本身重新实现一遍。
// ---------------------------------------------------------------------------

test('frontmatter:文档开头的 --- 到下一个 --- 之间被识别为排除区间', () => {
  const text = '---\ntitle: 测试\n@张三: 备注\n---\n正文提到 @李四';
  const range = findFrontmatterRange(text);
  assert.ok(range);
  const [start, end] = range;
  assert.ok(text.slice(start, end).startsWith('---'));
  assert.ok(text.slice(start, end).endsWith('---'));
  // frontmatter 区间应完整覆盖里面的 @张三,不应覆盖正文的 @李四
  const zhangIndex = text.indexOf('@张三');
  const liIndex = text.indexOf('@李四');
  assert.ok(zhangIndex >= start && zhangIndex < end);
  assert.ok(liIndex >= end);
});

test('frontmatter:未闭合(没有第二个 ---)不被识别为 frontmatter', () => {
  const text = '---\ntitle: 未闭合\n正文 @张三';
  const range = findFrontmatterRange(text);
  assert.equal(range, null);
});

test('frontmatter:文档不以 --- 开头时返回 null', () => {
  const range = findFrontmatterRange('普通正文 @张三');
  assert.equal(range, null);
});

test('围栏代码块:三个反引号之间的内容被识别为排除区间', () => {
  const text = '说明文字\n```\n@张三 不是提及\n```\n正文 @李四';
  const ranges = findFencedCodeRanges(text);
  assert.equal(ranges.length, 1);
  const [start, end] = ranges[0];
  const zhangIndex = text.indexOf('@张三');
  const liIndex = text.indexOf('@李四');
  assert.ok(zhangIndex >= start && zhangIndex < end);
  assert.ok(liIndex >= end);
});

test('围栏代码块:波浪线围栏也能识别', () => {
  const text = '~~~\n@张三\n~~~';
  const ranges = findFencedCodeRanges(text);
  assert.equal(ranges.length, 1);
});

test('围栏代码块:未闭合的代码块一直排除到文档末尾', () => {
  const text = '```\n@张三\n还在代码块里';
  const ranges = findFencedCodeRanges(text);
  assert.equal(ranges.length, 1);
  assert.equal(ranges[0][1], text.length);
});

test('行内代码:反引号包裹的内容被识别为排除区间,反引号外的提及不受影响', () => {
  const text = '参考 `@张三` 这种写法,但 @李四 是真实提及';
  const ranges = findInlineCodeRanges(text);
  assert.equal(ranges.length, 1);
  const zhangIndex = text.indexOf('@张三');
  const [start, end] = ranges[0];
  assert.ok(zhangIndex >= start && zhangIndex < end);
});

test('整合:computeExcludedRanges + filterMentionsOutsideExcluded 正确过滤 frontmatter/代码块/行内代码里的假提及', () => {
  const text = [
    '---',
    'owner: @张三',
    '---',
    '正文提到 @李四,代码示例:',
    '```',
    '@王五 不是提及',
    '```',
    '行内 `@赵六` 也不是提及,真实的是 @孙七',
  ].join('\n');

  const mentions = extractMentions(text);
  const excluded = computeExcludedRanges(text);
  const kept = filterMentionsOutsideExcluded(mentions, excluded);

  assert.deepEqual(
    kept.map((m) => m.name),
    ['李四', '孙七']
  );
});
