// 세션의 contextSnapshot (Record<string, unknown>) 을 화면이 쓰는 모양으로 느슨하게 읽는다.
// 서버 계약은 자유 객체라 키 이름이 조금 달라도 깨지지 않게 여러 후보를 본다.

export type SnapshotInfo = {
  /** 조립에 들어간 층 수 (L0~L3) */
  layers: number | null;
  cacheRead: number;
  cacheWrite: number;
  /** cache.write > 0 → 재기록 */
  rewritten: boolean;
  /** 층별 버전 (예: { L0: 3, L2: 1 }) */
  versions: Record<string, number>;
};

const LAYER_KEYS = ['L0', 'L1', 'L2', 'L3'];

function asNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

export function readSnapshot(snapshot: Record<string, unknown> | null | undefined): SnapshotInfo | null {
  if (!snapshot) return null;
  const s = snapshot;
  const cache = asRecord(s.cache);
  const cacheRead = asNumber(cache?.read) ?? asNumber(s.cacheReadTokens) ?? asNumber(s.cacheRead) ?? 0;
  const cacheWrite = asNumber(cache?.write) ?? asNumber(s.cacheWriteTokens) ?? asNumber(s.cacheWrite) ?? 0;

  let layers: number | null = null;
  const versions: Record<string, number> = {};
  if (Array.isArray(s.layers)) {
    layers = s.layers.length;
    for (const item of s.layers) {
      const r = asRecord(item);
      const layer = typeof r?.layer === 'string' ? r.layer : null;
      const v = asNumber(r?.version);
      if (layer && v !== null) versions[layer] = v;
    }
  } else if (asNumber(s.layers) !== null) {
    layers = asNumber(s.layers);
  } else {
    const layerObj = asRecord(s.layers) ?? asRecord(s.context) ?? s;
    const present = LAYER_KEYS.filter((k) => layerObj[k] !== undefined && layerObj[k] !== null);
    if (present.length) {
      layers = present.length;
      for (const k of present) {
        const v = asNumber(layerObj[k]) ?? asNumber(asRecord(layerObj[k])?.version);
        if (v !== null) versions[k] = v;
      }
    }
  }
  return { layers, cacheRead, cacheWrite, rewritten: cacheWrite > 0, versions };
}
