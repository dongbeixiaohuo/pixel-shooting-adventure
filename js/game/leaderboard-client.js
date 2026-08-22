export class LeaderboardClient {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.endpoint = options.endpoint ?? '/api/leaderboard';
    this.runsEndpoint = options.runsEndpoint ?? '/api/runs';
    this.timeoutMs = Number.isFinite(options.timeoutMs) ? Math.max(0, options.timeoutMs) : 10000;
  }

  async load(board = 'weekly') {
    const normalizedBoard = board === 'all_time' ? 'all_time' : 'weekly';
    const payload = await this.request({ endpoint: `${this.endpoint}?board=${normalizedBoard}` });
    return {
      ...payload,
      board: normalizedBoard,
      entries: Array.isArray(payload.entries) ? payload.entries : []
    };
  }

  async startRun(run) {
    return this.request({
      endpoint: this.runsEndpoint,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(run)
    });
  }

  async submit(entry) {
    return this.request({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(entry)
    });
  }

  async request(options = {}) {
    if (!this.fetchImpl) {
      throw new Error('Fetch API unavailable');
    }

    const { endpoint = this.endpoint, ...requestOptions } = options;
    const controller = !requestOptions.signal && globalThis.AbortController
      ? new AbortController()
      : null;
    const timeoutId = controller && this.timeoutMs > 0
      ? setTimeout(() => controller.abort(), this.timeoutMs)
      : null;

    try {
      const response = await this.fetchImpl(endpoint, {
        ...requestOptions,
        ...(controller ? { signal: controller.signal } : {})
      });
      if (!response.ok) {
        throw new Error(`Leaderboard request failed: ${response.status ?? 'unknown'}`);
      }
      return response.json();
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
}
