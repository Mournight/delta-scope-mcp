import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { focusSet } from '../../src/map/focus-engine.js';
import { sessionManager } from '../../src/session/session-manager.js';
import { timelineManager } from '../../src/timeline/manager.js';

const DEMO_HTML = resolve(import.meta.dirname ?? __dirname, '../fixtures/demo-app/complex.html');
const skipIfNoBrowser = process.env.SKIP_BROWSER_TESTS === '1';

describe.skipIf(skipIfNoBrowser)('动态时间窗采集', () => {
  it('应真实采集弹窗打开过程并生成产物', async () => {
    const session = await sessionManager.create(true);

    try {
      await session.page.goto('file:///' + DEMO_HTML.replace(/\\/g, '/'), { waitUntil: 'domcontentloaded' });

      await focusSet(session.id, session.page, [
        { mode: 'selector', selector: '[data-testid="open-modal-btn"]' },
        { mode: 'selector', selector: '[data-testid="modal-overlay"]' },
        { mode: 'selector', selector: '[data-testid="modal"]' },
      ], [
        'visibility',
        'rect',
        'style.opacity',
        'style.transform',
      ]);

      const activeWindow = await timelineManager.start(session);
      expect(activeWindow.status).toBe('recording');

      await session.page.click('[data-testid="open-modal-btn"]');
      timelineManager.recordAction(session.id, 'click', {
        selector: '[data-testid="open-modal-btn"]',
      });
      await session.page.waitForTimeout(800);
      await timelineManager.captureActionKeyframe(session, 'click');

      const sample = timelineManager.sample(session.id);
      expect(sample).not.toBeNull();
      expect(sample!.events.length).toBeGreaterThan(0);
      expect(sample!.events.some(event => event.source === 'focus-observer' || event.source === 'animation' || event.source === 'rrweb')).toBe(true);

      const completedWindow = await timelineManager.stop(session);
      expect(completedWindow.status).toBe('done');
      expect(completedWindow.rawEvents.length).toBeGreaterThan(0);
      expect(completedWindow.semanticEvents.length).toBeGreaterThan(0);

      const delta = timelineManager.getDelta(session.id);
      expect(delta).not.toBeNull();
      expect(delta!.semanticEvents.length).toBeGreaterThan(0);
      expect(typeof delta!.compactSummary).toBe('string');

      const keyframes = timelineManager.getKeyframes(session.id);
      expect(keyframes.length).toBeGreaterThanOrEqual(2);
      expect(keyframes.every(frame => existsSync(frame.filePath))).toBe(true);

      const anomalies = timelineManager.getAnomalies(session.id);
      expect(anomalies).not.toBeNull();
      expect(Array.isArray(anomalies)).toBe(true);

      const exportPath = timelineManager.exportBundle(session);
      expect(exportPath).not.toBe('');
      expect(existsSync(exportPath)).toBe(true);
    } finally {
      timelineManager.clearSession(session.id);
      await sessionManager.close(session.id).catch(() => {});
    }
  }, 45000);
});
