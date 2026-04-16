/**
 * CDP DOMSnapshot.captureSnapshot 封装
 */
import type { CDPSession } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('cdp-domsnapshot');

export interface SnapshotResult {
  nodes: any[];
  layouts: any[];
  strings: string[];
}

/**
 * 调用 DOMSnapshot.captureSnapshot
 */
export async function captureSnapshot(cdpSession: CDPSession): Promise<SnapshotResult> {
  log.debug('调用 DOMSnapshot.captureSnapshot');
  const result = await cdpSession.send('DOMSnapshot.captureSnapshot', {
    computedStyles: [
      'display', 'visibility', 'opacity', 'position', 'z-index',
      'overflow', 'transform', 'width', 'height',
    ],
    includeDOMRects: true,
  }) as any;

  return {
    nodes: result.documents?.[0]?.nodes ?? [],
    layouts: result.documents?.[0]?.layouts ?? [],
    strings: result.strings ?? [],
  };
}
