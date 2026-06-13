# DeltaScope MCP

[![npm version](https://img.shields.io/npm/v/delta-scope.svg)](https://www.npmjs.com/package/delta-scope) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

[中文](../README.md) · [日本語](README.ja.md) · **English**

A frontend dynamic debugging MCP for text-based models — enabling models without image input support to understand frontend dynamic behavior.

## Core Concepts

- **Initial static interface map** → `page_map` outputs page structure (landmarks / interactives / panels / overlays)
- **Incremental delta** → `timeline_get_delta` outputs semantic event timeline
- **Focus subscription tracking** → `focus_set` tracks only elements of interest, saving tokens

## Quick Start

**Users**: Simply configure `"command": "npx", "args": ["-y", "delta-scope@latest"]` in your MCP client. See [MCP Client Configuration](#mcp-client-configuration) below.

**Developers** (contributing):

```bash
git clone https://github.com/Mournight/delta-scope-mcp.git delta-scope && cd delta-scope
npm install
npx playwright install chromium

# Run tests
npm test

# Type check
npm run typecheck

# Start service (dev mode)
npm start
```

## MCP Client Configuration

DeltaScope is a stdio-transport MCP server. **No manual installation needed** — `npx` handles everything.

### One-line Config (All Clients)

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "npx",
      "args": ["-y", "delta-scope@latest"]
    }
  }
}
```

> `npx -y` automatically downloads delta-scope and its dependencies (including Playwright + Chromium). **First launch takes ~30s to download the browser; subsequent launches are instant.**

### Claude Code

```bash
# CLI add (recommended)
claude mcp add --transport stdio --scope project delta-scope -- npx -y delta-scope
```

Or project-level `.mcp.json`:

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "npx",
      "args": ["-y", "delta-scope@latest"]
    }
  }
}
```

### Claude Desktop

Edit `claude_desktop_config.json`:

- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "npx",
      "args": ["-y", "delta-scope@latest"]
    }
  }
}
```

### Cursor

Project root `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "delta-scope": {
      "command": "npx",
      "args": ["-y", "delta-scope@latest"]
    }
  }
}
```

### VS Code (Copilot / Continue)

`settings.json`:

```json
{
  "mcp.servers": {
    "delta-scope": {
      "command": "npx",
      "args": ["-y", "delta-scope@latest"]
    }
  }
}
```

### Global Install (Optional, Faster Startup)

```bash
npm install -g delta-scope
```

Config simplifies to `"command": "delta-scope"` (no args needed).

### Verify Connection

- **Claude Code**: Type `/mcp` to see connected servers
- **Claude Desktop**: After restart, check Settings → Developer → MCP
- **Cursor**: Check MCP panel for green connection status

## Workflow

```
1. session_create     → Create browser session
2. page_open          → Open target page
3. page_map           → Get page structure map
4. focus_set          → Set focus targets
5. timeline_start     → Start recording
6. page_action        → Execute action (click / hover / type / scroll / keydown)
7. timeline_stop      → Stop recording & compile
8. timeline_get_delta → Get semantic delta
9. timeline_get_anomalies → Get anomaly list
```

## MCP Tools (23)

| Tool | Description |
|------|-------------|
| `version` | Version info |
| `status` | Service status |
| `session_create` | Create isolated-mode Chromium session |
| `session_attach` | Attach to existing Chromium (CDP endpoint) |
| `session_list` | List active sessions |
| `session_close` | Close session |
| `page_open` | Open URL |
| `page_reload` | Reload page |
| `page_map` | Output page structure map |
| `element_search` | Multi-mode element search (semantic / selector / text / relation) |
| `element_inspect` | Element detail status (rect / visible / styles / animations) |
| `focus_set` | Set focus targets |
| `focus_add` | Add focus targets |
| `focus_clear` | Clear focus |
| `focus_preview` | Preview focus scope |
| `timeline_start` | Start timeline window (supports custom sampling rates) |
| `page_action` | Execute action |
| `timeline_stop` | Stop recording & compile |
| `timeline_sample` | Mid-point sampling |
| `timeline_get_delta` | Get semantic delta |
| `timeline_get_anomalies` | Get anomaly list |
| `timeline_get_keyframes` | Get keyframe index |
| `timeline_export_bundle` | Export full bundle |

## 8 Anomaly Detectors

1. **visibility_anomaly** — Element mounted but invisible for extended time
2. **geometry_anomaly** — rect size is 0 or position offset
3. **stacking_anomaly** — Focus element occluded by high z-index
4. **animation_mismatch** — Animation started but no style change
5. **layout_instability** — CLS > 0.1
6. **main_thread_jank** — longtask > 200ms
7. **scroll_linked_issue** — Element leaves viewport after scroll
8. **state_render_mismatch** — Post-action state inconsistent with render

## Tech Stack

- **MCP SDK**: `@modelcontextprotocol/sdk` ^1.12
- **Schema**: `zod` ^3.25
- **Browser Automation**: Playwright ^1.52 (Chromium)
- **DOM Incremental Recording**: rrweb ^1.1
- **Inject Bundler**: esbuild (IIFE)
- **Logging**: pino → stderr
- **Testing**: vitest

## Project Structure

```
src/
├── index.ts                    # Entry: stdio transport + graceful shutdown
├── server/
│   ├── create-server.ts        # McpServer instantiation
│   ├── schemas.ts              # Zod input/output schema
│   ├── register-tools.ts       # Unified 23-tool registration
│   ├── register-resources.ts   # Resource registration
│   └── sampling.ts             # Sampling capability negotiation
├── session/
│   ├── context.ts              # SessionContext data structure
│   ├── launch.ts               # Isolated-mode launch
│   ├── attach.ts               # CDP attach
│   └── session-manager.ts      # Session lifecycle manager
├── map/
│   ├── page-map.ts             # Page structure map generation
│   ├── accessibility-map.ts    # ARIA snapshot
│   ├── selector-engine.ts      # Multi-mode search
│   ├── dom-map.ts              # CDP DOMSnapshot
│   └── focus-engine.ts         # Focus engine
├── runtime/inject/
│   ├── bootstrap.ts            # Inject entry
│   ├── bridge.ts               # Page ↔ main process bridge
│   ├── rrweb-recorder.ts       # rrweb recording wrapper
│   ├── focus-observer.ts       # Focus attribute polling
│   ├── animations.ts           # Animation sampling
│   └── perf.ts                 # PerformanceObserver
├── cdp/
│   ├── session.ts              # CDPSession creation
│   ├── domsnapshot.ts          # DOMSnapshot API
│   ├── page.ts                 # Page layout metrics
│   ├── performance.ts          # Performance monitoring
│   ├── log.ts                  # Log domain collection
│   └── trace.ts                # Tracing domain
├── timeline/
│   ├── model.ts                # Window / RawEvent / SemanticEvent / Anomaly models
│   ├── compiler.ts             # Semantic delta compiler
│   ├── delta.ts                # Delta merge rules
│   ├── summary.ts              # Deterministic summary
│   └── anomalies/              # 8 anomaly detectors
├── artifacts/
│   ├── store.ts                # File system storage
│   ├── keyframes.ts            # Keyframe screenshots
│   └── bundle.ts               # Bundle export
├── resources/
│   ├── session-resource.ts     # Session resource
│   ├── timeline-resource.ts    # Timeline resource
│   └── anomaly-resource.ts    # Anomaly resource
└── utils/
    ├── logger.ts               # pino logger
    ├── ids.ts                  # Unique ID generation
    ├── time.ts                 # High-precision timestamp
    └── json.ts                 # JSON / NDJSON utilities
```

## Semantic Event Types (17)

| Type | Description |
|------|-------------|
| `node_mounted` | DOM node added |
| `node_unmounted` | DOM node removed |
| `visibility_changed` | Visibility change |
| `rect_changed` | Position/size change |
| `style_changed` | Style property change |
| `text_changed` | Text content change |
| `entered_viewport` | Element entered viewport |
| `scroll_changed` | Scroll position change |
| `animation_started` | Animation started |
| `animation_progressed` | Animation in progress |
| `animation_finished` | Animation finished |
| `layout_shift_detected` | Layout shift |
| `longtask_detected` | Long task |
| `overlay_appeared` | Overlay appeared |
| `overlap_detected` | Element overlap |
| `user_action` | User action (click/hover/type/scroll/keydown) |
| `stable` | Stable state |

## Sampling Configuration

`timeline_start` supports custom sampling frame rate:

```json
{
  "session_id": "sess_xxx",
  "sampling": {
    "fps": 30
  }
}
```

| Parameter | Default | Range | Description |
|-----------|---------|-------|-------------|
| `fps` | ~5fps | 1-60 | Sampling frame rate (integer). High fps auto-enables rAF per-frame + batch optimization |

Omit to use defaults (~5fps).

### Animation Tracking

DeltaScope tracks animations through two independent mechanisms:

| Mechanism | Semantic Events | Use Case | Principle |
|-----------|----------------|----------|-----------|
| Animation Observer | `animation_started` / `animation_progressed` / `animation_finished` | CSS transition, Web Animations API | Samples `playState` and `currentTime` via `document.getAnimations()` |
| Focus Observer | `rect_changed` / `style_changed` | CSS @keyframes animation, JS rAF/setInterval | Polls `getBoundingClientRect()` + `getComputedStyle()` on focused elements |

**Verified coverage of 41 animation scenarios** (9 categories):

- CSS @keyframes: transform / opacity / size / color / borderRadius / boxShadow / gradient / filter / clipPath
- CSS transition: transform / opacity / color / size / shadow / borderRadius / multi-property
- CSS timing: steps() / cubic-bezier / alternate / reverse / multiple / stagger
- Web Animations API: rotate / translate / scale / opacity / multi-property / composite
- JS rAF loop: textContent / style.transform / style.width / style.opacity
- setInterval: style.width
- SVG: `<animate>` / `<animateTransform>`

> rrweb simultaneously records global DOM mutations (node add/remove, text changes, scroll, viewport resize) as a third data channel.

## License

[MIT](https://opensource.org/licenses/MIT) © 2025 Mournight
