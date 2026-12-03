import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { bad } from "./errors";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_EDGE = 8000;

export type ProcessedImage = { buffer: Buffer; mime: "image/jpeg" | "image/png" | "image/webp"; ext: string };

function readU16(buf: Buffer, offset: number): number {
  return buf.readUInt16BE(offset);
}

function stripJpeg(input: Buffer): Buffer {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) throw bad("file_type");
  const out: Buffer[] = [Buffer.from([0xff, 0xd8])];
  let i = 2;
  let sawFrame = false;
  while (i < input.length) {
    if (input[i] !== 0xff) throw bad("file_type");
    while (i < input.length && input[i] === 0xff) i += 1;
    if (i >= input.length) break;
    const marker = input[i];
    i += 1;
    if (marker === 0xd9) {
      out.push(Buffer.from([0xff, 0xd9]));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 2 > input.length) throw bad("file_type");
    const size = readU16(input, i);
    if (size < 2 || i + size > input.length) throw bad("file_type");
    const segment = input.subarray(i - 2, i + size);
    if (marker === 0xda) {
      out.push(Buffer.from(segment));
      const scan = input.subarray(i + size);
      const end = scan.lastIndexOf(Buffer.from([0xff, 0xd9]));
      out.push(end >= 0 ? scan.subarray(0, end + 2) : scan);
      break;
    }
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) out.push(Buffer.from(segment));
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
      sawFrame = true;
      if (size >= 7) {
        const height = readU16(input, i + 3);
        const width = readU16(input, i + 5);
        if (width > MAX_EDGE || height > MAX_EDGE || width * height > 40_000_000) throw bad("file_size");
      }
    }
    i += size;
  }
  if (!sawFrame) throw bad("file_type");
  return Buffer.concat(out);
}

function crc32(buf: Buffer): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function stripPng(input: Buffer): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!input.subarray(0, 8).equals(sig)) throw bad("file_type");
  const parts: Buffer[] = [sig];
  let i = 8;
  let sawIhdr = false;
  let sawIend = false;
  while (i + 12 <= input.length) {
    const len = input.readUInt32BE(i);
    if (i + 12 + len > input.length) throw bad("file_type");
    const type = input.subarray(i + 4, i + 8).toString("ascii");
    const chunk = input.subarray(i, i + 12 + len);
    if (type === "IHDR") {
      sawIhdr = true;
      const width = input.readUInt32BE(i + 8);
      const height = input.readUInt32BE(i + 12);
      if (width > MAX_EDGE || height > MAX_EDGE || width * height > 40_000_000) throw bad("file_size");
    }
    if (type === "IEND") sawIend = true;
    const drop = type === "tEXt" || type === "iTXt" || type === "zTXt" || type === "eXIf" || type === "tIME";
    if (!drop) parts.push(chunk);
    i += 12 + len;
    if (type === "IEND") break;
  }
  if (!sawIhdr || !sawIend) throw bad("file_type");
  return Buffer.concat(parts);
}

function stripWebp(input: Buffer): Buffer {
  if (input.toString("ascii", 0, 4) !== "RIFF" || input.toString("ascii", 8, 12) !== "WEBP") throw bad("file_type");
  const chunks: Buffer[] = [];
  let i = 12;
  let sawImage = false;
  while (i + 8 <= input.length) {
    const id = input.toString("ascii", i, i + 4);
    const size = input.readUInt32LE(i + 4);
    const pad = size % 2;
    const end = i + 8 + size + pad;
    if (end > input.length) throw bad("file_type");
    if (id === "VP8 " || id === "VP8L" || id === "VP8X") sawImage = true;
    if (id === "EXIF" || id === "XMP ") {
      i = end;
      continue;
    }
    let chunk = input.subarray(i, end);
    if (id === "VP8X" && size >= 1) {
      chunk = Buffer.from(chunk);
      chunk[8] = chunk[8] & ~0x0c;
    }
    chunks.push(chunk);
    i = end;
  }
  if (!sawImage) throw bad("file_type");
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(body.length + 4, 4);
  header.write("WEBP", 8, "ascii");
  return Buffer.concat([header, body]);
}

export function processImage(input: Buffer): ProcessedImage {
  if (input.length === 0 || input.length > MAX_BYTES) throw bad("file_size");
  if (input[0] === 0xff && input[1] === 0xd8) return { buffer: stripJpeg(input), mime: "image/jpeg", ext: "jpg" };
  if (input[0] === 0x89 && input[1] === 0x50) return { buffer: stripPng(input), mime: "image/png", ext: "png" };
  if (input.toString("ascii", 0, 4) === "RIFF") return { buffer: stripWebp(input), mime: "image/webp", ext: "webp" };
  throw bad("file_type");
}

export function storeImage(uploadDir: string, processed: ProcessedImage): { abs: string; bytes: number; mime: string } {
  const name = `${crypto.randomBytes(16).toString("hex")}.${processed.ext}`;
  const abs = path.resolve(uploadDir, name);
  const root = path.resolve(uploadDir);
  if (!abs.startsWith(root + path.sep)) throw bad("file_type");
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(abs, processed.buffer);
  return { abs, bytes: processed.buffer.length, mime: processed.mime };
}

export function assertInside(uploadDir: string, file: string): string {
  const root = path.resolve(uploadDir);
  const abs = path.resolve(file);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw bad("not_found", 404);
  return abs;
}

void crc32;
