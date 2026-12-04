// Protocol 1 client. No Engine state is inferred from commands or HTTP writes.
import './http-uuid.js';

export class Preview {
  constructor(onChange) {
    this.onChange = onChange;
    this.state = 'closed';
    this.running = null;
    this.context = null;
  }
  update(state) { this.state = state; this.onChange(); }
  async open(project, context) {
    this.pair(crypto.randomUUID());
    window.open(`./dev/#session=${this.session}`, '_blank', 'noopener,noreferrer');
    await this.connect(project);
    return this.change('selectContext', project.savedRevision, context);
  }
  pair(session) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(session)) throw Error('Gib die Sitzungs-ID aus der Vorschau-URL ein.');
    this.close();
    this.session = session;
    this.channel = new BroadcastChannel(`golddos.preview.v1.${this.session}`);
    this.channel.onmessage = event => this.receive(event);
    this.running = this.context = this.instance = null;
    this.update('connecting');
  }
  async connect(project) {
    const r = await this.request('hello', {});
    if (r.schemaSet !== project.schemaSet || r.engineApi?.major !== project.requires.major ||
        r.engineApi.minor < project.requires.minMinor || !Array.isArray(r.capabilities) ||
        Object.entries(project.requires.capabilities).some(([id, version]) => !r.capabilities.some(c => c.id === id && c.version === version))) {
      this.update('incompatible');
      throw new Error('Die Vorschau unterstützt die benötigte Engine-Version nicht.');
    }
    return r;
  }
  receive({ data: r, origin }) {
    const p = this.pending;
    if (origin !== location.origin || !p || r?.type !== 'response' || r.protocolVersion !== 1 ||
        r.sessionId !== this.session || r.requestId !== p.id || r.operation !== p.operation ||
        typeof r.instanceId !== 'string' || (p.operation !== 'hello' && r.instanceId !== this.instance) ||
        r.requestedRevision !== (p.requested ?? null) || !['ok','error'].includes(r.outcome) ||
        !(r.runningRevision === null || typeof r.runningRevision === 'string')) return;
    if (p.operation === 'hello') this.instance = r.instanceId;
    this.running = r.runningRevision;
    this.context = r.context;
    this.pending = null;
    p.cleanup();
    this.update(r.readiness);
    if (r.outcome === 'error') p.reject(Object.assign(new Error(r.diagnostic?.message), { diagnostic: r.diagnostic }));
    else p.resolve(r);
  }
  request(operation, payload) {
    if (!this.channel || this.pending) throw new Error('Die Vorschau ist nicht verbunden oder wartet noch auf eine Antwort.');
    const id = crypto.randomUUID();
    const message = { type: 'request', protocolVersion: 1, sessionId: this.session, requestId: id, operation, payload };
    return new Promise((resolve, reject) => {
      const send = () => this.channel.postMessage(message);
      // hello has no side effects; the new tab may not yet be listening.
      const retry = operation === 'hello' ? setInterval(send, 200) : null;
      const timeout = setTimeout(() => {
        this.pending.cleanup(); this.pending = null;
        this.update('disconnected');
        reject(new Error('Das Spielfenster antwortet nicht. Erlaube das Öffnen des zweiten Tabs und starte die Vorschau erneut.'));
      }, operation === 'hello' ? 5000 : 3500);
      this.pending = { id, operation, requested: payload.requestedRevision, resolve, reject,
        cleanup() { clearInterval(retry); clearTimeout(timeout); } };
      send();
    });
  }
  change(operation, revision, context = {}) {
    if (!revision || !['idle','active'].includes(this.state)) throw new Error('Prüfe zuerst die Verbindung zur Vorschau.');
    return this.request(operation, { expectedRunningRevision: this.running, requestedRevision: revision, ...context });
  }
  close() {
    if (this.pending) {
      this.pending.cleanup(); this.pending.reject(new Error('Preview session closed.')); this.pending = null;
    }
    this.channel?.close(); this.channel = null;
  }
}
