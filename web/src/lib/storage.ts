// 마지막으로 쓴 세션·에이전트를 브라우저에 남긴다 (로그인 토큰은 api/auth.ts)

export const LAST_SESSION_KEY = 'edufactory.lastSession';
export const LAST_AGENT_KEY = 'edufactory.lastAgent';

export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없는 환경
  }
}
