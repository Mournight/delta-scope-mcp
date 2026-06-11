/**
 * Markdown 轻量解析器 + 假流式输出
 * 覆盖: text_changed, node_mounted, style_changed, animation_started/progressed/finished
 */

const MARKDOWN_CONTENT = `# DeltaScope 技术架构文档

## 核心理念

DeltaScope 采用 **初始静态界面图谱 + 后续增量 delta + 聚焦订阅追踪** 的三层架构，将前端运行过程编译成文本模型高效可读的时序语义流。

> 这不是另一个 Playwright MCP 包装器，而是一个全新的前端动态调试范式。

## 工作流概览

1. \`session_create\` — 创建隔离浏览器会话
2. \`page_open\` — 打开目标页面
3. \`page_map\` — 获取页面结构图谱
4. \`focus_set\` — 设置聚焦目标
5. \`timeline_start\` — 开始录制
6. \`page_action\` — 执行用户动作
7. \`timeline_stop\` — 停止录制并编译
8. \`timeline_get_delta\` — 获取语义增量

## 八大异常检测

| 异常类型 | 检测内容 | 阈值 |
|---------|---------|------|
| visibility_anomaly | 元素挂载后长时间不可见 | 500ms |
| geometry_anomaly | rect 尺寸为 0 或位置偏移 | x∈[-100,2000] |
| stacking_anomaly | 焦点元素被高 z-index 遮挡 | zIndex > 1000 |
| animation_mismatch | 动画启动但无样式变化 | 500ms |
| layout_instability | CLS > 0.1 | 0.1 |
| main_thread_jank | longtask > 200ms | 200ms |
| scroll_linked_issue | 滚动后元素脱离 viewport | 200ms |
| state_render_mismatch | 动作后状态与渲染不一致 | 1s |

## 代码示例

\`\`\`typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const server = new McpServer({
  name: 'delta-scope',
  version: '0.2.0',
}, {
  capabilities: { logging: {}, resources: {}, tools: {} },
});

server.registerTool('page_map', {
  description: '输出页面结构图谱',
  inputSchema: z.object({ session_id: z.string() }),
}, async ({ session_id }) => {
  const map = await generatePageMap(session_id);
  return { content: [{ type: 'text', text: JSON.stringify(map) }] };
});

const transport = new StdioServerTransport();
await server.connect(transport);
\`\`\`

## 语义事件类型

系统将原始 DOM 事件编译为 **17 种**语义事件：

- **DOM 生命周期**: \`node_mounted\`, \`node_unmounted\`
- **可见性**: \`visibility_changed\`, \`entered_viewport\`
- **几何**: \`rect_changed\`
- **样式**: \`style_changed\`
- **文本**: \`text_changed\`
- **滚动**: \`scroll_changed\`
- **动画**: \`animation_started\`, \`animation_progressed\`, \`animation_finished\`
- **性能**: \`layout_shift_detected\`, \`longtask_detected\`
- **覆盖**: \`overlay_appeared\`, \`overlap_detected\`
- **状态**: \`stable\`

## 设计原则

**按需观测，节省 token** — 模型不用全页全量追踪，而是先选择它关心的元素或区域，只追这些目标及其关联元素的关键字段。

---

*文档版本: v0.2.0 | 最后更新: 2025-06*
`;

/**
 * 简易 Markdown → HTML 转换
 */
function parseMarkdown(md) {
  let html = md
    // Code blocks
    .replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const highlighted = highlightCode(code.trim(), lang);
      return `<div class="code-block"><div class="code-header"><span class="code-lang">${lang || 'text'}</span></div><div class="code-body">${highlighted}</div></div>`;
    })
    // Tables
    .replace(/\|(.+)\|\n\|[-| ]+\|\n((?:\|.+\|\n?)+)/g, (_, header, body) => {
      const ths = header.split('|').filter(s => s.trim()).map(s => `<th>${s.trim()}</th>`).join('');
      const rows = body.trim().split('\n').map(row => {
        const tds = row.split('|').filter(s => s.trim()).map(s => `<td>${s.trim()}</td>`).join('');
        return `<tr>${tds}</tr>`;
      }).join('');
      return `<table><thead><tr>${ths}</tr></thead><tbody>${rows}</tbody></table>`;
    })
    // Blockquotes
    .replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>')
    // Headers
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    // Horizontal rule
    .replace(/^---$/gm, '<hr>')
    // Bold
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // Italic
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // Inline code
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // Lists
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/^(\d+)\. (.+)$/gm, '<li>$2</li>')
    // Links
    .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>')
    // Paragraphs
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>');

  // Wrap loose <li> in <ul>
  html = html.replace(/((?:<li>.*<\/li>\s*)+)/g, '<ul>$1</ul>');
  return `<p>${html}</p>`;
}

/**
 * 简易代码高亮
 */
function highlightCode(code, lang) {
  const lines = code.split('\n');
  return lines.map((line, i) => {
    let highlighted = escapeHtml(line);
    // Keywords
    highlighted = highlighted.replace(/\b(import|from|const|let|var|async|await|function|return|new|export|default|if|else|class|extends|interface|type|enum|try|catch|throw|switch|case|break|continue|for|while|do|in|of|as|is|typeof|instanceof|void|null|undefined|true|false)\b/g, '<span class="tok-keyword">$1</span>');
    // Strings
    highlighted = highlighted.replace(/(&apos;[^&apos;]*&apos;|&quot;[^&quot;]*&quot;|`[^`]*`)/g, '<span class="tok-string">$1</span>');
    // Numbers
    highlighted = highlighted.replace(/\b(\d+\.?\d*)\b/g, '<span class="tok-number">$1</span>');
    // Types
    highlighted = highlighted.replace(/\b(McpServer|StdioServerTransport|z\.string|z\.object)\b/g, '<span class="tok-type">$1</span>');
    // Functions
    highlighted = highlighted.replace(/(\w+)\s*\(/g, '<span class="tok-func">$1</span>(');
    // Comments
    highlighted = highlighted.replace(/(\/\/.*$)/gm, '<span class="tok-comment">$1</span>');
    return `<div class="code-line"><span class="code-line-num">${i + 1}</span><span class="code-line-content">${highlighted}</span></div>`;
  }).join('');
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/**
 * 假流式输出 — 模拟大模型逐字输出
 * 每秒约 100 字，随机延迟模拟真实打字节奏
 */
class FakeStreamer {
  constructor(container, options = {}) {
    this.container = container;
    this.charsPerSecond = options.charsPerSecond || 100;
    this.minDelay = options.minDelay || 5;
    this.maxDelay = options.maxDelay || 20;
    this.onComplete = options.onComplete || null;
    this.onChunk = options.onChunk || null;
    this._abort = false;
    this._running = false;
  }

  async stream(text) {
    this._abort = false;
    this._running = true;
    this.container.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'md-container';
    this.container.appendChild(wrapper);

    // 先解析完整 markdown
    const fullHtml = parseMarkdown(text);
    // 逐字输出纯文本，最后替换为 HTML
    const plainText = text;
    let buffer = '';
    const cursor = document.createElement('span');
    cursor.className = 'stream-cursor';

    for (let i = 0; i < plainText.length; i++) {
      if (this._abort) break;
      buffer += plainText[i];
      // 每 20 个字符渲染一次 markdown（性能优化）
      if (i % 20 === 0 || i === plainText.length - 1) {
        wrapper.innerHTML = parseMarkdown(buffer);
        wrapper.appendChild(cursor);
        // 滚动到底部
        wrapper.scrollTop = wrapper.scrollHeight;
        if (this.onChunk) this.onChunk(i, plainText.length);
      }
      // 随机延迟模拟真实打字
      const delay = this.minDelay + Math.random() * (this.maxDelay - this.minDelay);
      await sleep(delay);
    }

    // 最终渲染完整 HTML
    wrapper.innerHTML = fullHtml;
    cursor.remove();
    this._running = false;
    if (this.onComplete) this.onComplete();
  }

  abort() {
    this._abort = true;
  }

  get isRunning() { return this._running; }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// 导出
window.MarkdownModule = {
  parseMarkdown,
  highlightCode,
  FakeStreamer,
  MARKDOWN_CONTENT,
};
