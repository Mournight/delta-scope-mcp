# DeltaScope MCP

面向文本模型的前端动态调试 MCP — 让不支持图像输入的模型也能理解前端动态行为。

## 核心理念

- **初始静态界面图谱** → `page_map` 输出页面结构（landmarks/interactives/panels/overlays）
- **后续增量 delta** → `timeline_get_delta` 输出语义事件时间线
- **聚焦订阅追踪** → `focus_set` 只追踪关心的元素，节省 token

## 工作流

```
1. session_create     → 创建浏览器会话
2. page_open          → 打开目标页面
3. page_map           → 获取页面结构图谱
4. focus_set          → 设置聚焦目标
5. timeline_start     → 开始录制
6. page_action        → 执行动作（click/hover/type/scroll/keydown）
7. timeline_stop      → 停止录制并编译
8. timeline_get_delta → 获取语义增量
9. timeline_get_anomalies → 获取异常列表
```

## MCP Tools（23 个）

| 工具 | 说明 |
|------|------|
| `version` | 版本信息 |
| `status` | 服务状态 |
| `session_create` | 创建 isolated 模式 Chromium 会话 |
| `session_attach` | 附着到已有 Chromium（CDP 端点） |
| `session_list` | 列出活跃会话 |
| `session_close` | 关闭会话 |
| `page_open` | 打开 URL |
| `page_reload` | 重载页面 |
| `page_map` | 输出页面结构图谱 |
| `element_search` | 多模式元素搜索 |
| `element_inspect` | 元素详细状态 |
| `focus_set` | 设置聚焦目标 |
| `focus_add` | 追加聚焦目标 |
| `focus_clear` | 清除聚焦 |
| `focus_preview` | 预览聚焦范围 |
| `timeline_start` | 开启时间窗 |
| `page_action` | 执行动作 |
| `timeline_stop` | 停止录制并编译 |
| `timeline_sample` | 中间采样 |
| `timeline_get_delta` | 获取语义增量 |
| `timeline_get_anomalies` | 获取异常列表 |
| `timeline_get_keyframes` | 获取关键帧索引 |
| `timeline_export_bundle` | 导出完整 bundle |

## 8 类异常检测

1. **visibility_anomaly** — 元素挂载后长时间不可见
2. **geometry_anomaly** — rect 尺寸为 0 或位置偏移
3. **stacking_anomaly** — 焦点元素被高 z-index 遮挡
4. **animation_mismatch** — 动画启动但无样式变化
5. **layout_instability** — CLS > 0.1
6. **main_thread_jank** — longtask > 200ms
7. **scroll_linked_issue** — scroll 后元素脱离 viewport
8. **state_render_mismatch** — 动作后状态与渲染不一致

## 技术栈

- **MCP SDK**: `@modelcontextprotocol/sdk` v1.29+
- **Schema**: `zod/v4`
- **浏览器自动化**: Playwright (Chromium)
- **DOM 增量录制**: rrweb v1
- **注入打包**: esbuild (IIFE)
- **日志**: pino → stderr
- **测试**: vitest

## 快速开始

```bash
# 克隆并安装依赖
git clone <repo-url> delta-scope && cd delta-scope
npm install

# 安装 Playwright 浏览器（首次必须）
npx playwright install chromium

# 验证服务启动
npm start
# 日志输出到 stderr，MCP 协议走 stdin/stdout

# 运行测试
npm test

# 类型检查
npm run typecheck
```

## MCP 客户端配置

DeltaScope 是 stdio 传输的 MCP 服务器。安装后 `delta-scope` 命令全局可用，**无需写死路径**。

### 前置步骤

```bash
cd delta-scope
npm install
npx playwright install chromium   # 首次必须
npm link                           # 注册全局命令 delta-scope
```

> `npm link` 后，`delta-scope` 命令在任意目录可用。它会自动检测编译产物（`dist/`），不存在时 fallback 到 `tsx` 运行 TS 源码。

### Claude Code

**方式一：命令行（推荐）**

```bash
# 项目级（写入 .mcp.json，可提交 Git 共享给团队）
claude mcp add --transport stdio --scope project delta-scope -- delta-scope

# 用户级（全局可用）
claude mcp add --transport stdio --scope user delta-scope -- delta-scope
```

**方式二：手动编辑配置文件**

项目级 `.mcp.json`（放在项目根目录）：

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "delta-scope"
    }
  }
}
```

用户级 `~/.claude.json`：

```json
{
  "projects": {
    "/your/project/path": {
      "mcpServers": {
        "delta-scope": {
          "command": "delta-scope"
        }
      }
    }
  }
}
```

### Claude Desktop

编辑 `claude_desktop_config.json`：

- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "delta-scope"
    }
  }
}
```

### Cursor

项目根目录 `.cursor/mcp.json`：

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "delta-scope"
    }
  }
}
```

### VS Code (Copilot / Continue)

`settings.json`：

```json
{
  "mcp.servers": {
    "delta-scope": {
      "command": "delta-scope"
    }
  }
}
```

### 未 npm link 的替代方案

如果不想 `npm link`，也可直接用 `npx` 从源码运行（需写项目路径）：

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "npx",
      "args": ["tsx", "src/index.ts"],
      "cwd": "/path/to/delta-scope"
    }
  }
}
```

> 💡 `.mcp.json` 支持环境变量展开：`"cwd": "${PROJECT_ROOT}/delta-scope"`

### 验证连接

- **Claude Code**: 输入 `/mcp` 查看已连接的服务器
- **Claude Desktop**: 重启后查看 Settings → Developer → MCP
- **Cursor**: 查看 MCP 面板是否显示绿色连接状态

## 项目结构

```
src/
├── index.ts              # 入口：stdio transport + graceful shutdown
├── server/
│   ├── create-server.ts  # McpServer 实例化
│   ├── schemas.ts        # Zod input/output schema
│   ├── register-tools.ts # 统一注册 23 个 tools
│   ├── register-resources.ts # 注册 resources
│   └── sampling.ts       # Sampling 能力协商
├── session/
│   ├── context.ts        # SessionContext 数据结构
│   ├── launch.ts         # isolated 模式启动
│   ├── attach.ts         # CDP 附着
│   └── session-manager.ts # 会话生命周期管理器
├── map/
│   ├── page-map.ts       # 页面结构图谱生成
│   ├── accessibility-map.ts # ARIA 快照
│   ├── selector-engine.ts # 多模式搜索
│   ├── dom-map.ts        # CDP DOMSnapshot
│   └── focus-engine.ts   # 聚焦引擎
├── runtime/inject/
│   ├── bootstrap.ts      # 注入入口
│   ├── bridge.ts         # 页面↔主进程通信桥
│   ├── rrweb-recorder.ts # rrweb 录制封装
│   ├── focus-observer.ts # 聚焦属性轮询
│   ├── animations.ts     # 动画采样
│   └── perf.ts           # PerformanceObserver
├── cdp/
│   ├── session.ts        # CDPSession 创建
│   ├── domsnapshot.ts    # DOMSnapshot API
│   ├── page.ts           # Page 布局度量
│   ├── performance.ts    # Performance 监控
│   ├── log.ts            # Log 域日志收集
│   └── trace.ts          # Tracing 域
├── timeline/
│   ├── model.ts          # Window/RawEvent/SemanticEvent/Anomaly 数据模型
│   ├── compiler.ts       # 语义 delta 编译器
│   ├── delta.ts          # Delta 合并规则
│   ├── summary.ts        # Deterministic summary
│   └── anomalies/        # 8 类异常检测器
├── artifacts/
│   ├── store.ts          # 文件系统存储
│   ├── keyframes.ts      # 关键帧截图
│   └── bundle.ts         # Bundle 导出
├── resources/
│   ├── session-resource.ts
│   ├── timeline-resource.ts
│   └── anomaly-resource.ts
└── utils/
    ├── logger.ts         # pino 日志
    ├── ids.ts            # 唯一 ID 生成
    ├── time.ts           # 高精度时间戳
    └── json.ts           # JSON/NDJSON 工具
```

## License

MIT
