import { RANKING_RULE_VERSION, normalizeLeaderboardSelection } from '../shared/leaderboard-rules.js';

export class LeaderboardClient {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.endpoint = options.endpoint ?? '/api/leaderboard';
    this.runsEndpoint = options.runsEndpoint ?? '/api/runs';
    this.timeoutMs = Number.isFinite(options.timeoutMs) ? Math.max(0, options.timeoutMs) : 10000;
  }

  async load(board = 'weekly', selection = {}) {
    const normalizedBoard = board === 'all_time' ? 'all_time' : 'weekly';
    const partition = normalizeLeaderboardSelection(selection);
    const query = new URLSearchParams({ board: normalizedBoard, ...partition });
    const payload = await this.request({ endpoint: `${this.endpoint}?${query}` });
    if (payload.board !== normalizedBoard || payload.mode !== partition.mode || payload.ruleVersion !== partition.ruleVersion) {
      throw new Error('Leaderboard partition missing or mismatched');
    }
    return {
      ...payload,
      board: normalizedBoard,
      entries: Array.isArray(payload.entries) ? payload.entries : []
    };
  }

  async startRun(run) {
    const payload = { ...run, ruleVersion: run.ruleVersion ?? RANKING_RULE_VERSION };
    const ticket = await this.request({
      endpoint: this.runsEndpoint,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!ticket.runId || !ticket.challengeId || ticket.mode !== payload.mode || ticket.ruleVersion !== payload.ruleVersion) {
      throw new Error('Leaderboard ticket partition missing or mismatched');
    }
    return ticket;
  }

  async submit(entry) {
    const result = await this.request({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(entry)
    });
    if (!result?.entry || result.entry.runId !== entry.runId || result.entry.mode !== entry.mode
      || result.entry.ruleVersion !== entry.ruleVersion || result.entry.challengeId !== entry.challengeId || !Array.isArray(result.entries)) {
      throw new Error('Leaderboard receipt missing or mismatched');
    }
    return result;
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
        const error = new Error(`Leaderboard request failed: ${response.status ?? 'unknown'}`);
        error.statusCode = response.status;
        throw error;
      }
      return await response.json();
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
}
