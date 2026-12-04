import { isIP } from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import { Diagnostic } from './diagnostics.js';

const dnsName = name => typeof name === 'string' && name.length <= 253 &&
  name.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) &&
  !/^(?:0x[\da-f]+|\d+)$/i.test(name.split('.').at(-1));
const literal = host => isIP(host) === 6 ? `[${host}]` : host;

export function listenOptions({ host = '127.0.0.1', port = 0 } = {}) {
  if (typeof host === 'string' && host.startsWith('[') && host.endsWith(']') && isIP(host.slice(1,-1)) === 6) host = host.slice(1,-1);
  if (typeof host !== 'string' || host.includes('%') || (!isIP(host) && !dnsName(host))) {
    throw new Diagnostic('INVALID_HOST', 'GOLDDOS_HOST must be an IP address or hostname (no scheme, path or port).');
  }
  if (!/^\d+$/.test(String(port)) || Number(port) > 65535) {
    throw new Diagnostic('INVALID_PORT', 'GOLDDOS_PORT must be a decimal port from 0 to 65535.');
  }
  return { host, port: Number(port) };
}

// Build authorities from the listener and this machine, never from untrusted
// Host/Forwarded headers or a DNS lookup on a client-supplied name.
export function endpoints(host, { address, family, port }) {
  const wildcard = address === '0.0.0.0' || address === '::';
  const loopback = address.startsWith('127.') || address === '::1';
  const interfaces = wildcard ? Object.values(networkInterfaces()).flat().filter(i =>
    i && !i.scopeid && (family === 'IPv6' || i.family === family)) : [];
  const names = new Set([host, address, ...interfaces.map(i => i.address)]);
  if (wildcard || loopback) names.add('localhost');
  if (!loopback && dnsName(hostname())) names.add(hostname());
  const originOf = name => new URL(`http://${literal(name)}:${port}`).origin;
  const origins = new Map();
  for (const name of names) {
    const url = new URL(originOf(name));
    origins.set(url.host, url.origin);
    origins.set(`${url.hostname}:${port}`, url.origin); // explicit :80 is also valid
  }
  const reachable = interfaces.find(i => !i.internal && i.family === family)?.address;
  return {
    binding: `${literal(address)}:${port}`,
    origin: originOf(wildcard ? reachable ?? (family === 'IPv6' ? '::1' : '127.0.0.1') : host),
    requestOrigin: authority => origins.get(authority?.toLowerCase())
  };
}
