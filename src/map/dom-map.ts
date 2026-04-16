/**
 * CDP DOMSnapshot 补充布局数据
 * 通过 CDP DOMSnapshot.captureSnapshot 获取 DOM + layout + style + bounds
 */
import type { CDPSession } from 'playwright';
import { createModuleLogger } from '../utils/logger.js';

const log = createModuleLogger('dom-map');

export interface DomMapResult {
  /** 节点列表（精简版） */
  nodes: DomNode[];
  /** 布局信息 */
  layouts: LayoutInfo[];
}

export interface DomNode {
  nodeId: number;
  tagName: string | null;
  attributes: Record<string, string>;
  childNodeIds: number[];
  parentNodeId: number | null;
}

export interface LayoutInfo {
  nodeId: number;
  bounds: { x: number; y: number; width: number; height: number } | null;
  styles: Record<string, string>;
}

/**
 * 通过 CDP DOMSnapshot 获取 DOM + 布局数据
 */
export async function captureDomMap(cdpSession: CDPSession): Promise<DomMapResult> {
  log.debug('采集 DOMSnapshot...');

  try {
    const result = await cdpSession.send('DOMSnapshot.captureSnapshot', {
      computedStyles: [
        'display', 'visibility', 'opacity', 'position', 'z-index',
        'overflow', 'transform', 'width', 'height', 'top', 'left',
        'pointer-events', 'background-color',
      ],
      includeDOMRects: true,
      includePaintOrder: true,
    }) as any;

    return parseDomSnapshot(result);
  } catch (error) {
    log.warn('DOMSnapshot 采集失败: %s', error instanceof Error ? error.message : String(error));
    return { nodes: [], layouts: [] };
  }
}

interface CdpSnapshotResult {
  documents: Array<{
    nodes: {
      nodeId: number[];
      nodeName: string[];
      nodeValue: string[];
      attributes: number[][];
      parentIndex: number[];
      childNodeIndexes: number[][];
    };
    layouts: Array<{
      nodeIndex: number[];
      bounds: number[];
      styles: number[][];
    }>;
  }>;
  strings: string[];
}

function parseDomSnapshot(result: any): DomMapResult {
  const nodes: DomNode[] = [];
  const layouts: LayoutInfo[] = [];

  for (const doc of result.documents) {
    const { nodes: rawNodes, layouts: rawLayouts } = doc;
    const strings = result.strings;

    // 解析节点
    for (let i = 0; i < rawNodes.nodeId.length; i++) {
      const attrPairs = rawNodes.attributes[i] || [];
      const attributes: Record<string, string> = {};
      for (let j = 0; j < attrPairs.length; j += 2) {
        const key = strings[attrPairs[j]] || '';
        const val = strings[attrPairs[j + 1]] || '';
        if (key) attributes[key] = val;
      }

      const tagName = rawNodes.nodeName[i] ? strings[rawNodes.nodeName[i] ?? 0] : null;

      nodes.push({
        nodeId: rawNodes.nodeId[i],
        tagName,
        attributes,
        childNodeIds: (rawNodes.childNodeIndexes[i] || []).map((ci: number) => rawNodes.nodeId[ci] ?? -1),
        parentNodeId: rawNodes.parentIndex[i] >= 0 ? rawNodes.nodeId[rawNodes.parentIndex[i]] ?? null : null,
      });
    }

    // 解析布局
    if (rawLayouts && rawLayouts.length > 0) {
      const layout = rawLayouts[0];
      for (let i = 0; i < layout.nodeIndex.length; i++) {
        const boundsBase = i * 4;
        const bounds = layout.bounds.length > boundsBase + 3
          ? {
              x: layout.bounds[boundsBase],
              y: layout.bounds[boundsBase + 1],
              width: layout.bounds[boundsBase + 2],
              height: layout.bounds[boundsBase + 3],
            }
          : null;

        const styleIdx = layout.styles[i] || [];
        const styles: Record<string, string> = {};
        for (let j = 0; j < styleIdx.length; j += 2) {
          const key = strings[styleIdx[j]] || '';
          const val = strings[styleIdx[j + 1]] || '';
          if (key) styles[key] = val;
        }

        layouts.push({
          nodeId: rawNodes.nodeId[layout.nodeIndex[i]] ?? -1,
          bounds,
          styles,
        });
      }
    }
  }

  return { nodes, layouts };
}
