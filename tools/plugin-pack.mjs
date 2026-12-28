#!/usr/bin/env node
/* 把 extensions/evxl-zh-cn 打包成固定 ID 的 CRX3：extensions/evxl-zh-cn.crx
 * 固定签名密钥在 extensions/evxl-zh-cn.pem；勿换密钥，否则扩展 ID 会变，旧安装无法覆盖升级。
 * 用法：node tools/plugin-pack.mjs
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC = join(ROOT, 'extensions', 'evxl-zh-cn');
const PEM = join(ROOT, 'extensions', 'evxl-zh-cn.pem');
const OUT = join(ROOT, 'extensions', 'evxl-zh-cn.crx');
if (!existsSync(PEM)) { console.error('missing key:', PEM); process.exit(1); }

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
const files = walk(SRC);
const manifest = JSON.parse(readFileSync(join(SRC, 'manifest.json'), 'utf8'));

// ---- minimal ZIP (deflate raw + CRC32) ----
const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); table[n] = c >>> 0; }
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files, base) {
  const local = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(relative(base, f).split(sep).join('/'), 'utf8');
    const raw = readFileSync(f);
    const comp = deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(0, 10); lh.writeUInt32LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    local.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(0, 12); ch.writeUInt32LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += lh.length + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16); eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...local, cd, eocd]);
}
const zipBuf = zip(files, SRC);
const priv = createPrivateKey(readFileSync(PEM));
const pubDer = createPublicKey(priv).export({ type: 'spki', format: 'der' });
const crxId = createHash('sha256').update(pubDer).digest().subarray(0, 16);
function varint(n) { const out = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); return Buffer.from(out); }
function fieldBytes(tag, buf) { return Buffer.concat([varint((tag << 3) | 2), varint(buf.length), buf]); }
const signedData = fieldBytes(1, crxId);
const signed = Buffer.concat([Buffer.from('CRX3 SignedData\0', 'binary'), Buffer.alloc(4), signedData, zipBuf]);
signed.writeUInt32LE(signedData.length, 16);
const sig = sign('sha256', signed, priv);
const proof = Buffer.concat([fieldBytes(1, pubDer), fieldBytes(2, sig)]);
const header = Buffer.concat([fieldBytes(2, proof), fieldBytes(10000, signedData)]);
const head = Buffer.alloc(12);
head.write('Cr24', 0, 4, 'ascii'); head.writeUInt32LE(3, 4); head.writeUInt32LE(header.length, 8);
writeFileSync(OUT, Buffer.concat([head, header, zipBuf]));
const id = [...crxId.toString('hex')].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
console.log(JSON.stringify({ name: manifest.name, version: manifest.version, id, files: files.length, crx: OUT, size: readFileSync(OUT).length }));