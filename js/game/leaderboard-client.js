export class LeaderboardClient {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.endpoint = options.endpoint ?? '/api/leaderboard';
  }

  async load() {
    const payload = await this.request();
    return Array.isArray(payload.entries) ? payload.entries : [];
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

    const response = await this.fetchImpl(this.endpoint, options);
    if (!response.ok) {
      throw new Error(`Leaderboard request failed: ${response.status ?? 'unknown'}`);
    }
    return response.json();
  }
}
