import http from 'node:http';
import type { AddressInfo } from 'node:net';

type Mode = 'forward' | 'down' | 'error';

/**
 * Sits between the browser and the app so that a test can really break the connection:
 * `down` cuts open connections and drops new ones, `error` cuts them and answers 503.
 */
export class FlakyProxy {
  private mode: Mode = 'forward';
  private readonly server: http.Server;
  private readonly target: URL;
  streamRequests = 0;

  private constructor(target: string) {
    this.target = new URL(target);
    this.server = http.createServer((request, response) => this.handle(request, response));
  }

  static async start(target: string) {
    const proxy = new FlakyProxy(target);
    await new Promise<void>((resolve) => proxy.server.listen(0, '127.0.0.1', resolve));
    return proxy;
  }

  get url() {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  set(mode: Mode) {
    this.mode = mode;
    if (mode !== 'forward') this.server.closeAllConnections();
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  private handle(request: http.IncomingMessage, response: http.ServerResponse) {
    if (request.url?.startsWith('/api/stream/')) this.streamRequests++;
    if (this.mode === 'down') return void request.socket.destroy();
    if (this.mode === 'error') return void response.writeHead(503).end();

    const upstream = http.request(
      {
        host: this.target.hostname,
        port: this.target.port,
        path: request.url,
        method: request.method,
        headers: request.headers,
      },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
        answer.on('error', () => response.destroy());
      },
    );
    upstream.on('error', () => response.destroy());
    response.on('close', () => upstream.destroy());
    request.pipe(upstream);
  }
}
