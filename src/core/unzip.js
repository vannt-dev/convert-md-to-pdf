/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
const zlib = require('zlib');
const { crc32 } = require('./zip');

/**
 * A ZIP archive reader, enough for the Word templates `--reference-docx` takes. The archive comes
 * from someone else, so nothing in it is taken at its word: sizes and places are checked against
 * the file, and what is unpacked is limited in number and size.
 */

const LIMITS = {
  entries: 10000,
  // Unpacked, in bytes: one entry, and all those that are read.
  entry: 64 * 1024 * 1024,
  total: 256 * 1024 * 1024
};
const END_RECORD = 0x06054b50;
const CENTRAL_ENTRY = 0x02014b50;
const LOCAL_ENTRY = 0x04034b50;

/** Where the "end of central directory" record is: last in the file, but for a comment. */
function findEndRecord(bytes) {
  for (let at = bytes.length - 22; at >= 0 && at >= bytes.length - 22 - 0xffff; at--) {
    if (bytes.readUInt32LE(at) === END_RECORD && at + 22 + bytes.readUInt16LE(at + 20) <= bytes.length) return at;
  }
  return -1;
}

/**
 * Opens an archive. Its entries are unpacked one by one, when they are read.
 * @param {Buffer} bytes
 * @param {Object} [limits] Tests lower LIMITS with it
 * @returns {{ names: string[], read: (name: string) => Buffer }} `read` throws when the entry does
 *   not exist, is damaged, or unpacks to more than the limits
 * @throws {Error} When it is not a ZIP archive, or its directory is damaged
 */
function openZip(bytes, limits = {}) {
  const max = { ...LIMITS, ...limits };
  const end = findEndRecord(bytes);
  if (end === -1) throw new Error('it is cut short or not a ZIP archive');
  const count = bytes.readUInt16LE(end + 10);
  let at = bytes.readUInt32LE(end + 16);
  // ZIP64, for archives of over 4 GB or 65534 entries.
  if (count === 0xffff || at === 0xffffffff) throw new Error('it is too large');
  if (count > max.entries) throw new Error(`it holds more than ${max.entries} files`);

  const entries = new Map();
  for (let index = 0; index < count; index++) {
    if (at + 46 > end || bytes.readUInt32LE(at) !== CENTRAL_ENTRY) throw new Error('its list of files is damaged');
    const nameLength = bytes.readUInt16LE(at + 28);
    const next = at + 46 + nameLength + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
    if (next > end) throw new Error('its list of files is damaged');
    const name = bytes.toString('utf8', at + 46, at + 46 + nameLength);
    if (entries.has(name)) throw new Error(`it holds ${name} twice`);
    entries.set(name, {
      encrypted: (bytes.readUInt16LE(at + 8) & 1) === 1,
      method: bytes.readUInt16LE(at + 10),
      crc: bytes.readUInt32LE(at + 16),
      packed: bytes.readUInt32LE(at + 20),
      size: bytes.readUInt32LE(at + 24),
      offset: bytes.readUInt32LE(at + 42)
    });
    at = next;
  }

  const unpacked = new Map();
  let total = 0;
  const read = name => {
    if (unpacked.has(name)) return unpacked.get(name);
    const entry = entries.get(name);
    if (!entry) throw new Error(`${name} is not in it`);
    if (entry.encrypted) throw new Error('it is protected by a password');
    total += entry.size;
    if (entry.size > max.entry || total > max.total) throw new Error(`${name} is too large`);
    const { offset } = entry;
    if (offset + 30 > bytes.length || bytes.readUInt32LE(offset) !== LOCAL_ENTRY) throw new Error(`${name} is damaged`);
    const start = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28);
    if (start + entry.packed > bytes.length) throw new Error(`${name} is damaged`);
    const packed = bytes.subarray(start, start + entry.packed);
    let data = packed;
    if (entry.method === 8) {
      try {
        // Stops at the size the entry claims, so a small file cannot unpack to gigabytes.
        data = zlib.inflateRawSync(packed, { maxOutputLength: Math.max(entry.size, 1) });
      } catch (_) {
        throw new Error(`${name} is damaged`);
      }
    } else if (entry.method !== 0) {
      throw new Error(`${name} is packed in a way that is not supported`);
    }
    if (data.length !== entry.size || crc32(data) !== entry.crc) throw new Error(`${name} is damaged`);
    unpacked.set(name, data);
    return data;
  };
  return { names: [...entries.keys()], read };
}

module.exports = { openZip };
