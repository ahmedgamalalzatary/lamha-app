import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { Injectable } from '@nestjs/common';
import { CATALOG } from '@tawsela/shared';

/** Addresses a link from a file must never reach: this server, its network, cloud metadata. */
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['224.0.0.0', 3],
] as const) {
  PRIVATE.addSubnet(net, bits, 'ipv4');
}
for (const [net, bits] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  PRIVATE.addSubnet(net, bits, 'ipv6');
}

function isPrivate(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return PRIVATE.check(mapped[1]!, 'ipv4');
  return PRIVATE.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
}

/** Why a link failed, in the words the upload's problem list shows. */
export class ImageFetchError extends Error {
  constructor(
    message: string,
    /** The site did not answer, or was too busy: worth asking once more. */
    readonly temporary = false,
  ) {
    super(message);
  }
}

/**
 * A new image link from a store file (item 16): fetched by the API, only from a public address
 * (checked again on every redirect), only an image, at most the upload limit. The bytes then go
 * through the usual upload pipeline (sharp). Tests replace this with a fake.
 */
@Injectable()
export class ImageFetcher {
  async fetch(link: string): Promise<Buffer> {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      throw new ImageFetchError('رابط غير صحيح');
    }
    for (let hop = 0; hop < 4; hop++) {
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ImageFetchError('الرابط لازم يبدأ بـ http أو https');
      const host = url.hostname.replace(/^\[|\]$/g, '');
      const addresses = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
      if (!addresses.length) throw new ImageFetchError('الموقع مش موجود', true);
      if (addresses.some(isPrivate)) throw new ImageFetchError('الرابط لعنوان داخلي، مش مسموح');
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) }).catch(() => {
        throw new ImageFetchError('الموقع مردّش', true);
      });
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url);
        continue;
      }
      if (!res.ok) throw new ImageFetchError(`الموقع رجّع ${res.status}`, res.status >= 500 || res.status === 429);
      if (!(res.headers.get('content-type') ?? '').startsWith('image/')) throw new ImageFetchError('الرابط مش صورة');
      return readCapped(res, CATALOG.uploadMaxBytes);
    }
    throw new ImageFetchError('الرابط بيحوّل كتير');
  }
}

async function readCapped(res: Response, max: number): Promise<Buffer> {
  if (Number(res.headers.get('content-length') ?? 0) > max) throw new ImageFetchError('الصورة أكبر من 8 ميجا');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new ImageFetchError('الصورة أكبر من 8 ميجا');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
