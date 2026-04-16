/**
 * 关键帧截图管理
 * 使用 page.screencast 或降级为 page.screenshot
 */
import type { Page } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createModuleLogger } from '../utils/logger.js';
import { generateKeyframeId } from '../utils/ids.js';

const log = createModuleLogger('keyframes');

export interface Keyframe {
  id: string;
  trigger: string;
  timestamp: number;
  filePath: string;
}

/**
 * 拍摄关键帧截图
 */
export async function captureKeyframe(
  page: Page,
  artifactDir: string,
  windowId: string,
  trigger: string,
): Promise<Keyframe | null> {
  try {
    const id = generateKeyframeId();
    const timestamp = Date.now();
    const dir = join(artifactDir, 'sampled', 'keyframes');
    mkdirSync(dir, { recursive: true });
    const fileName = `${windowId}_${trigger}_${timestamp}.jpeg`;
    const filePath = join(dir, fileName);

    const buffer = await page.screenshot({ type: 'jpeg', quality: 60 });
    const { writeFile } = await import('node:fs/promises');
    await writeFile(filePath, buffer);

    log.debug('关键帧截图: %s (%s)', trigger, fileName);
    return { id, trigger, timestamp, filePath };
  } catch (error) {
    log.warn('关键帧截图失败: %s', error instanceof Error ? error.message : String(error));
    return null;
  }
}

/**
 * 批量拍摄关键帧
 */
export async function captureKeyframes(
  page: Page,
  artifactDir: string,
  windowId: string,
  triggers: string[],
): Promise<Keyframe[]> {
  const results: Keyframe[] = [];
  for (const trigger of triggers) {
    const kf = await captureKeyframe(page, artifactDir, windowId, trigger);
    if (kf) results.push(kf);
  }
  return results;
}
