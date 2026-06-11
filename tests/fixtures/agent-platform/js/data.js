/**
 * 示例数据
 */

const SAMPLE_AGENTS = [
  { name: 'GPT-4 Turbo', status: 'online', model: 'gpt-4-turbo', tasks: 142, latency: '1.2s' },
  { name: 'Claude 3.5 Sonnet', status: 'online', model: 'claude-3.5-sonnet', tasks: 98, latency: '0.8s' },
  { name: 'Gemini Pro', status: 'busy', model: 'gemini-pro', tasks: 67, latency: '1.5s' },
  { name: 'Llama 3 70B', status: 'offline', model: 'llama-3-70b', tasks: 234, latency: '2.1s' },
  { name: 'Mistral Large', status: 'online', model: 'mistral-large', tasks: 56, latency: '0.9s' },
];

const SAMPLE_CONVERSATIONS = [
  { role: 'user', content: '帮我分析一下这个前端项目的性能瓶颈' },
  { role: 'assistant', content: '我来分析一下。首先使用 DeltaScope 的 page_map 获取页面结构...' },
  { role: 'user', content: '主要关注动画和布局稳定性' },
  { role: 'assistant', content: '好的，让我设置 focus_set 追踪关键元素，然后启动 timeline_start...' },
];

const SAMPLE_METRICS = {
  fps: 58,
  cls: 0.05,
  lcp: 1200,
  fid: 45,
  ttfb: 120,
  domNodes: 1847,
  jsHeapSize: '24.3 MB',
  cssRules: 342,
};

window.SampleData = { SAMPLE_AGENTS, SAMPLE_CONVERSATIONS, SAMPLE_METRICS };
