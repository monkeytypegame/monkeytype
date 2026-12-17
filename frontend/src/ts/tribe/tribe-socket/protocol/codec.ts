// copied from monkeytype-tribe's src/protocol/codec.ts: change both together
import { NAMES } from "./names";

/**
 * Packs JSON-like values into MessagePack bytes, with the names both sides
 * know (./names.ts) sent as numbers:
 * - an object key in NAMES is its index; any other key is a string, so a
 *   number in key position always means a name
 * - a string value in NAMES is an extension (NAME_EXT) holding its index
 *
 * Reads back exactly what JSON would give: undefined keys are left out, NaN
 * is null. Runs in Node, Bun and browsers.
 */

const NIL = 0xc0;
const FALSE = 0xc2;
const TRUE = 0xc3;
const FLOAT64 = 0xcb;
const UINT8 = 0xcc;
const UINT16 = 0xcd;
const UINT32 = 0xce;
const INT8 = 0xd0;
const INT16 = 0xd1;
const INT32 = 0xd2;
const FIXEXT1 = 0xd4;
const STR8 = 0xd9;
const STR16 = 0xda;
const STR32 = 0xdb;
const ARRAY16 = 0xdc;
const ARRAY32 = 0xdd;
const MAP16 = 0xde;
const MAP32 = 0xdf;

const NAME_EXT = 0;

// deeper than any event; a hostile packet can't overflow the stack
const MAX_DEPTH = 32;

const nameIndexes = new Map<string, number>(
  NAMES.map((name, index) => [name, index]),
);
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

type WithToJson = { toJSON?: unknown };

export class PackWriter {
  private bytes = new Uint8Array(1024);
  private view = new DataView(this.bytes.buffer);
  private length = 0;

  reset(): void {
    this.length = 0;
  }

  /** A copy: the buffer is reused for the next packet. */
  finish(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }

  private reserve(size: number): void {
    const needed = this.length + size;
    if (needed <= this.bytes.length) return;
    const bytes = new Uint8Array(Math.max(needed, this.bytes.length * 2));
    bytes.set(this.bytes);
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer);
  }

  byte(value: number): void {
    this.reserve(1);
    this.bytes[this.length++] = value;
  }

  private uint16(type: number, value: number): void {
    this.reserve(3);
    this.bytes[this.length] = type;
    this.view.setUint16(this.length + 1, value);
    this.length += 3;
  }

  private uint32(type: number, value: number): void {
    this.reserve(5);
    this.bytes[this.length] = type;
    this.view.setUint32(this.length + 1, value);
    this.length += 5;
  }

  number(value: number): void {
    if (Number.isInteger(value)) {
      if (value >= 0) {
        if (value < 0x80) {
          this.byte(value);
          return;
        }
        if (value < 0x100) {
          this.byte(UINT8);
          this.byte(value);
          return;
        }
        if (value < 0x10000) {
          this.uint16(UINT16, value);
          return;
        }
        if (value < 0x100000000) {
          this.uint32(UINT32, value);
          return;
        }
      } else if (value >= -0x80000000) {
        if (value >= -0x20) {
          this.byte(value & 0xff);
        } else if (value >= -0x80) {
          this.byte(INT8);
          this.byte(value & 0xff);
        } else if (value >= -0x8000) {
          this.uint16(INT16, value & 0xffff);
        } else {
          this.uint32(INT32, value >>> 0);
        }
        return;
      }
    } else if (!Number.isFinite(value)) {
      this.byte(NIL);
      return;
    }
    this.reserve(9);
    this.bytes[this.length] = FLOAT64;
    this.view.setFloat64(this.length + 1, value);
    this.length += 9;
  }

  private sized(
    size: number,
    fixed: { type: number; max: number },
    type8: number | undefined,
    type16: number,
    type32: number,
  ): void {
    if (size <= fixed.max) {
      this.byte(fixed.type | size);
    } else if (type8 !== undefined && size < 0x100) {
      this.byte(type8);
      this.byte(size);
    } else if (size < 0x10000) {
      this.uint16(type16, size);
    } else {
      this.uint32(type32, size);
    }
  }

  private static readonly fixedString = { type: 0xa0, max: 31 };
  private static readonly fixedArray = { type: 0x90, max: 15 };
  private static readonly fixedMap = { type: 0x80, max: 15 };

  /** A string written out, even if it's in NAMES. */
  private text(value: string): void {
    const size = value.length;
    // short ASCII (ids, names): much faster than TextEncoder
    if (size <= 31) {
      this.reserve(size + 1);
      const start = this.length + 1;
      let i = 0;
      for (; i < size; i++) {
        const code = value.charCodeAt(i);
        if (code >= 0x80) break;
        this.bytes[start + i] = code;
      }
      if (i === size) {
        this.bytes[this.length] = PackWriter.fixedString.type | size;
        this.length = start + size;
        return;
      }
    }
    const encoded = textEncoder.encode(value);
    this.sized(encoded.length, PackWriter.fixedString, STR8, STR16, STR32);
    this.reserve(encoded.length);
    this.bytes.set(encoded, this.length);
    this.length += encoded.length;
  }

  /** In a position that only ever holds a string: object keys, event names. */
  key(value: string): void {
    const index = nameIndexes.get(value);
    if (index !== undefined) this.number(index);
    else this.text(value);
  }

  arrayHeader(size: number): void {
    this.sized(size, PackWriter.fixedArray, undefined, ARRAY16, ARRAY32);
  }

  value(value: unknown): void {
    switch (typeof value) {
      case "number":
        this.number(value);
        return;
      case "string": {
        const index = nameIndexes.get(value);
        if (index !== undefined && index < 0x100) {
          this.byte(FIXEXT1);
          this.byte(NAME_EXT);
          this.byte(index);
        } else {
          this.text(value);
        }
        return;
      }
      case "boolean":
        this.byte(value ? TRUE : FALSE);
        return;
      case "object":
        if (value === null) this.byte(NIL);
        else if (Array.isArray(value)) this.array(value);
        else this.object(value);
        return;
      case "bigint":
        throw new TypeError("can't pack a bigint");
      default:
        // undefined, function, symbol: null in an array, like JSON
        this.byte(NIL);
    }
  }

  private array(values: unknown[]): void {
    this.arrayHeader(values.length);
    for (const value of values) this.value(value);
  }

  private object(value: object): void {
    const { toJSON } = value as WithToJson;
    if (typeof toJSON === "function") {
      this.value((toJSON as () => unknown).call(value));
      return;
    }
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    let size = 0;
    for (const key of keys) if (isSent(record[key])) size++;
    this.sized(size, PackWriter.fixedMap, undefined, MAP16, MAP32);
    for (const key of keys) {
      const item = record[key];
      if (!isSent(item)) continue;
      this.key(key);
      this.value(item);
    }
  }
}

function isSent(value: unknown): boolean {
  return (
    value !== undefined &&
    typeof value !== "function" &&
    typeof value !== "symbol"
  );
}

/** Reads untrusted bytes: anything malformed throws. */
export class PackReader {
  private readonly bytes: Uint8Array;
  private readonly view: DataView;
  private offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get done(): boolean {
    return this.offset === this.bytes.length;
  }

  private advance(size: number): number {
    const start = this.offset;
    if (size > this.bytes.length - start) throw new Error("packet cut short");
    this.offset = start + size;
    return start;
  }

  byte(): number {
    return this.view.getUint8(this.advance(1));
  }

  private uint16(): number {
    return this.view.getUint16(this.advance(2));
  }

  private uint32(): number {
    return this.view.getUint32(this.advance(4));
  }

  private text(size: number): string {
    const start = this.advance(size);
    if (size <= 31) {
      let text = "";
      let i = start;
      for (; i < start + size; i++) {
        const code = this.view.getUint8(i);
        if (code >= 0x80) break;
        text += String.fromCharCode(code);
      }
      if (i === start + size) return text;
    }
    return textDecoder.decode(this.bytes.subarray(start, start + size));
  }

  private static nameAt(index: number): string {
    const name = NAMES[index];
    if (name === undefined) throw new Error(`unknown name ${index}`);
    return name;
  }

  key(): string {
    const type = this.byte();
    if (type < 0x80) return PackReader.nameAt(type);
    if (type === UINT8) return PackReader.nameAt(this.byte());
    if (type === UINT16) return PackReader.nameAt(this.uint16());
    const size = this.stringSize(type);
    if (size === undefined) throw new Error("a key must be a string");
    return this.text(size);
  }

  private stringSize(type: number): number | undefined {
    if (type >= 0xa0 && type <= 0xbf) return type & 0x1f;
    if (type === STR8) return this.byte();
    if (type === STR16) return this.uint16();
    if (type === STR32) return this.uint32();
    return undefined;
  }

  arraySize(type: number): number | undefined {
    if (type >= 0x90 && type <= 0x9f) return type & 0x0f;
    if (type === ARRAY16) return this.uint16();
    if (type === ARRAY32) return this.uint32();
    return undefined;
  }

  private mapSize(type: number): number | undefined {
    if (type >= 0x80 && type <= 0x8f) return type & 0x0f;
    if (type === MAP16) return this.uint16();
    if (type === MAP32) return this.uint32();
    return undefined;
  }

  value(depth = 0): unknown {
    const type = this.byte();
    if (type < 0x80) return type;
    if (type >= 0xe0) return type - 0x100;
    switch (type) {
      case NIL:
        return null;
      case FALSE:
        return false;
      case TRUE:
        return true;
      case FLOAT64:
        return this.view.getFloat64(this.advance(8));
      case UINT8:
        return this.byte();
      case UINT16:
        return this.uint16();
      case UINT32:
        return this.uint32();
      case INT8:
        return this.view.getInt8(this.advance(1));
      case INT16:
        return this.view.getInt16(this.advance(2));
      case INT32:
        return this.view.getInt32(this.advance(4));
      case FIXEXT1:
        if (this.byte() !== NAME_EXT) throw new Error("unknown extension");
        return PackReader.nameAt(this.byte());
    }
    const stringSize = this.stringSize(type);
    if (stringSize !== undefined) return this.text(stringSize);
    if (depth >= MAX_DEPTH) throw new Error("packet nested too deep");
    const arraySize = this.arraySize(type);
    if (arraySize !== undefined) return this.array(arraySize, depth + 1);
    const mapSize = this.mapSize(type);
    if (mapSize !== undefined) return this.object(mapSize, depth + 1);
    throw new Error(`unknown type 0x${type.toString(16)}`);
  }

  // a false size runs out of bytes: nothing is allocated up front
  private array(size: number, depth: number): unknown[] {
    const values: unknown[] = [];
    for (let i = 0; i < size; i++) values.push(this.value(depth));
    return values;
  }

  private object(size: number, depth: number): Record<string, unknown> {
    const object: Record<string, unknown> = {};
    for (let i = 0; i < size; i++) {
      const key = this.key();
      const value = this.value(depth);
      if (key === "__proto__") {
        // an own key like JSON.parse makes, not the object's prototype
        Object.defineProperty(object, key, {
          value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      } else {
        object[key] = value;
      }
    }
    return object;
  }
}
