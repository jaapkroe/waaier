# Makes test/zstd.bin, the frames test/zstd.test.mjs decodes one after the
# other, and test/zstd.json, where each lies: synthetic data compressed by
# pyarrow (as Parquet's pages are), a few frames by the system's libzstd for
# what pyarrow does not write (a content checksum, tables repeated from the
# block before), and frames made by hand for the rare forms; each with the
# size and SHA-256 of what pyarrow's own decompression makes of it. It
# writes nothing unless the frames reach every kind of block, literals
# section, table and header in EVERY.
#
#   /tmp/v/bin/python test/zstd.py    # the venv of routes/README.md
import ctypes, ctypes.util, hashlib, json, os, random, struct
import pyarrow as pa

R = random.Random(8878)
cases = []
frames = bytearray()
seen = set()


def add(name, z, size):
    raw = pa.decompress(z, decompressed_size=size, codec='zstd', asbytes=True)
    cases.append(dict(name=name, size=len(raw), sha256=hashlib.sha256(raw).hexdigest(), at=len(frames), length=len(z)))
    frames.extend(z)
    census(z)


# The forms a decoder reads apart (RFC 8878). The header of raw and RLE
# literals is read alike, and so is that of Huffman and treeless ones.
EVERY = {
    'skippable frame', 'checksum', 'single segment', 'window descriptor',
    *(f'content size in {n} bytes' for n in (0, 1, 2, 4, 8)), *(f'dictionary ID in {n} bytes' for n in (0, 1, 2, 4)),
    'raw block', 'RLE block', 'compressed block',
    'raw literals', 'RLE literals', *(f'raw or RLE literals, header of {n} bytes' for n in (1, 2, 3)),
    *(f'{k} literals, {n} streams' for k in ('Huffman', 'treeless') for n in (1, 4)),
    *(f'Huffman or treeless literals, header of {n} bytes' for n in (3, 4, 5)), 'Huffman weights by FSE', 'Huffman weights in 4 bits',
    'no sequences', *(f'number of sequences in {n} bytes' for n in (1, 2, 3)),
    *(f'{t} table {m}' for t in ('literal length', 'offset', 'match length') for m in ('predefined', 'RLE', 'FSE', 'repeated')),
}


def census(z):
    p = 0
    while p < len(z):
        if struct.unpack_from('<I', z, p)[0] >> 4 == 0x184D2A5:
            seen.add('skippable frame')
            p += 8 + struct.unpack_from('<I', z, p + 4)[0]
            continue
        fhd = z[p + 4]
        single, did, fcs, checksum = fhd >> 5 & 1, [0, 1, 2, 4][fhd & 3], [fhd >> 5 & 1, 2, 4, 8][fhd >> 6], fhd >> 2 & 1
        seen.update({f'content size in {fcs} bytes', f'dictionary ID in {did} bytes', 'single segment' if single else 'window descriptor'})
        if checksum:
            seen.add('checksum')
        p += 5 + (not single) + did + fcs
        last = 0
        while not last:
            h = int.from_bytes(z[p:p + 3], 'little')
            last, kind, size = h & 1, h >> 1 & 3, h >> 3
            seen.add(['raw block', 'RLE block', 'compressed block'][kind])
            if kind == 2:
                contents(z[p + 3:p + 3 + size])
            p += 3 + (1 if kind == 1 else size)
        p += 4 * checksum


def contents(b):
    kind, form = b[0] & 3, b[0] >> 2 & 3
    if kind < 2:
        n = [1, 2, 1, 3][form]
        seen.update({['raw literals', 'RLE literals'][kind], f'raw or RLE literals, header of {n} bytes'})
        size = int.from_bytes(b[:n], 'little') >> (3 if n == 1 else 4)
        p = n + (size if kind == 0 else 1)
    else:
        n = [3, 3, 4, 5][form]
        seen.update({f'{["Huffman", "treeless"][kind - 2]} literals, {4 if form else 1} streams', f'Huffman or treeless literals, header of {n} bytes'})
        if kind == 2:
            seen.add('Huffman weights by FSE' if b[n] < 128 else 'Huffman weights in 4 bits')
        p = n + (int.from_bytes(b[:n], 'little') >> 4 >> [10, 10, 14, 18][form])
    count = b[p]
    if count == 0:
        seen.add('no sequences')
        return
    n = 1 if count < 128 else 2 if count < 255 else 3
    seen.add(f'number of sequences in {n} bytes')
    modes = b[p + n]
    for t, m in zip(('literal length', 'offset', 'match length'), (modes >> 6, modes >> 4 & 3, modes >> 2 & 3)):
        seen.add(f'{t} table {["predefined", "RLE", "FSE", "repeated"][m]}')


def zstd(data, level):
    return pa.Codec('zstd', compression_level=level).compress(data, asbytes=True)


def streamed(data):
    sink = pa.BufferOutputStream()
    with pa.CompressedOutputStream(sink, 'zstd') as s:
        s.write(data)
    return sink.getvalue().to_pybytes()


vocabulary = [bytes(R.choice(b'aeioulnrstdkgbmpvwz') for _ in range(R.randint(1, 8))) for _ in range(24)]
def text(n):
    out = bytearray()
    while len(out) < n:
        out += R.choice(vocabulary) + R.choice([b' ', b' ', b' ', b', ', b'.\n'])
    return bytes(out[:n])


def wkb(n):
    out, x, y = bytearray(), 5.85, 51.84
    while len(out) < n:
        k = R.randint(4, 40)
        out += struct.pack('<BIII', 1, 3, 1, k)
        for _ in range(k):
            x += R.uniform(-1e-4, 1e-4)
            y += R.uniform(-1e-4, 1e-4)
            out += struct.pack('<dd', x, y)
    return bytes(out[:n])


small = text(4000)
for level in (-5, 1, 3, 19):
    add(f'text, level {level}', zstd(small, level), len(small))
page = text(3000)
edits = bytearray()  # three blocks of copies with words changed: Huffman tables reused
while len(edits) < 300000:
    at = R.randrange(len(page))
    page = page[:at] + text(R.randint(1, 12)) + page[at + R.randint(1, 12):]
    edits += page
add('edited copies over three blocks, level 3', zstd(bytes(edits), 3), len(edits))
add('empty, level 3', zstd(b'', 3), 0)
noise = R.randbytes(200)
add('random bytes, level 3', zstd(noise, 3), len(noise))
chunk = R.randbytes(700)
repeats = chunk * 300  # matches longer than 65539 bytes
add('long repeats, level 9', zstd(repeats, 9), len(repeats))
zeros = bytes(200000) + b'end' + bytes(100000)
add('zeros, level 1', zstd(zeros, 1), len(zeros))
geometry = wkb(2000)
add('geometry, level 19', zstd(geometry, 19), len(geometry))
eight = bytes(R.choices(b'abcdefgh', k=18500))  # over 16383 Huffman literals: the 5-byte literals header
add('eight byte values, level 1', zstd(eight, 1), len(eight))
digits = bytes(R.choices(range(10), [40, 20, 10, 8, 6, 5, 4, 3, 2, 2], k=4500))  # weights as 4-bit numbers
add('ten byte values, level 3', zstd(digits, 3), len(digits))
seg = R.randbytes(600)
spaced = b''.join(seg[:a] + b'  ' + seg[a:] for a in (R.randrange(600) for _ in range(20)))
add('spaced copies, level 3', zstd(spaced, 3), len(spaced))
triples = [R.randbytes(3) for _ in range(300)]
short = b''.join(R.choices(triples, k=1000))  # many short matches
add('short matches, level 19', zstd(short, 19), len(short))
mixed = small[:2500] + bytes(700000) + small[:1500]  # over the 512 KB window of level 1: a window descriptor
add('mixed over the window, level 1', zstd(mixed, 1), len(mixed))
add('streamed, no content size', streamed(small[:2000]), 2000)
two = zstd(small[:1500], 3) + zstd(geometry[:1000], 19)
add('two frames', two, 2500)
skip = lambda m, payload: struct.pack('<II', 0x184D2A50 + m, len(payload)) + payload
add('skippable frames around two', skip(0, b'') + zstd(small[:1000], 3) + skip(15, R.randbytes(40)) + streamed(page[:1000]) + skip(7, b'x'), 2000)

# From the system's libzstd: a content checksum, which pyarrow does not
# write, and blocks flushed every 300 bytes, which repeat the tables of the
# block before.
lib = ctypes.CDLL(ctypes.util.find_library('zstd'))
lib.ZSTD_createCCtx.restype = ctypes.c_void_p
lib.ZSTD_freeCCtx.argtypes = [ctypes.c_void_p]
lib.ZSTD_CCtx_setParameter.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int]
lib.ZSTD_CCtx_setPledgedSrcSize.argtypes = [ctypes.c_void_p, ctypes.c_ulonglong]
lib.ZSTD_isError.argtypes = [ctypes.c_size_t]
class Buffer(ctypes.Structure):
    _fields_ = [('at', ctypes.c_char_p), ('size', ctypes.c_size_t), ('pos', ctypes.c_size_t)]
lib.ZSTD_compressStream2.restype = ctypes.c_size_t
lib.ZSTD_compressStream2.argtypes = [ctypes.c_void_p, ctypes.POINTER(Buffer), ctypes.POINTER(Buffer), ctypes.c_int]
def libzstd(data, level, checksum=0, content_size=1, every=None):
    cctx = lib.ZSTD_createCCtx()
    for k, v in ((100, level), (200, content_size), (201, checksum)):  # level, content size flag, checksum flag
        assert not lib.ZSTD_isError(lib.ZSTD_CCtx_setParameter(cctx, k, v))
    if content_size:
        lib.ZSTD_CCtx_setPledgedSrcSize(cctx, len(data))
    dst = ctypes.create_string_buffer(len(data) + 1000)
    out = Buffer(ctypes.cast(dst, ctypes.c_char_p), len(dst), 0)
    every = every or max(len(data), 1)
    for k in range(0, max(len(data), 1), every):
        piece = data[k:k + every]
        src = Buffer(piece, len(piece), 0)
        end = 2 if k + every >= len(data) else 1  # ZSTD_e_end, ZSTD_e_flush
        while True:
            left = lib.ZSTD_compressStream2(cctx, ctypes.byref(out), ctypes.byref(src), end)
            assert not lib.ZSTD_isError(left)
            if left == 0 and src.pos == len(piece):
                break
    lib.ZSTD_freeCCtx(cctx)
    return dst.raw[:out.pos]
for n in (0, 31, 32, 1000, 70001):  # all ways XXH64 ends: stripes of 32, then 8, 4 and 1 byte
    add(f'checksum, {n} bytes', libzstd(repeats[:n], 3, checksum=1), n)
add('checksum, no content size', libzstd(small[:2004], 3, checksum=1, content_size=0), 2004)  # 62 stripes, 8, 8 and 4 bytes
add('blocks of 300 bytes, level 19', libzstd(small[:1600], 19, every=300), 1600)

# Frame headers in their other forms, made by hand round the blocks of a
# frame: a dictionary ID of 0 in 1, 2 or 4 bytes, the content size in 2 or 8
# bytes, a window size between two powers of two.
def blocks(z):
    fhd = z[4]
    single, did, fcs = fhd >> 5 & 1, [0, 1, 2, 4][fhd & 3], [fhd >> 5 & 1, 2, 4, 8][fhd >> 6]
    return z[5 + (not single) + did + fcs:]
body = blocks(zstd(small[:1500], 3))  # one block
def frame(fcs_flag, single, did_size, fcs, window=None):
    head = bytes([fcs_flag << 6 | single << 5 | [0, 1, 2, None, 3][did_size]])
    if not single:
        head += bytes([window])
    head += bytes(did_size)
    if fcs_flag == 1:
        head += struct.pack('<H', fcs - 256)
    elif fcs_flag == 2:
        head += struct.pack('<I', fcs)
    elif fcs_flag == 3:
        head += struct.pack('<Q', fcs)
    elif single:
        head += bytes([fcs])
    return struct.pack('<I', 0xFD2FB528) + head + body
add('header: dictionary ID 0 in 1 byte', frame(1, 1, 1, 1500), 1500)
add('header: dictionary ID 0 in 2 bytes, content size in 8', frame(3, 1, 2, 1500), 1500)
add('header: dictionary ID 0 in 4 bytes, window of 4.5 KB', frame(1, 0, 4, 1500, 2 << 3 | 1), 1500)

# A Huffman stream of one byte: two symbols of one bit each (weights given
# as 4-bit numbers), five literals, no sequences; a window of 1 KB.
lits = bytes([0x52, 0xC0, 0x00, 0x80, 0x10, 0x36])  # compressed, 1 stream, 5 of 3 bytes; 1 weight; 1 0 1 1 0
block = lits + b'\x00'
add('Huffman stream of one byte', struct.pack('<IBB', 0xFD2FB528, 0, 0) + struct.pack('<I', len(block) << 3 | 5)[:3] + block, 5)

# Four Huffman streams of one byte each, two symbols in each.
lits = bytes([0x86, 0x00, 0x03, 0x80, 0x10, 1, 0, 1, 0, 1, 0, 0x06, 0x05, 0x07, 0x04])  # 8 of 12 bytes; 1 weight; jumps; 10 01 11 00
block = lits + b'\x00'
add('four Huffman streams of one byte', struct.pack('<IBB', 0xFD2FB528, 0, 0) + struct.pack('<I', len(block) << 3 | 5)[:3] + block, 8)

# The longest literal length code: 65536 RLE literals, then a match of 3
# at offset 1 (offset code 2 and its 2 bits 0, literal length code 35 and
# its 16 bits 0).
seqs = bytes([0x0D, 0x00, 0x10]) + b'z' + b'\x01' + bytes([1 << 6 | 1 << 4 | 1 << 2, 35, 2, 0]) + bytes([0, 0, 4])
add('65536 literals in a sequence', struct.pack('<IBB', 0xFD2FB528, 0, 10 << 3) + struct.pack('<I', len(seqs) << 3 | 5)[:3] + seqs, 65539)

# An offset of 26 bits, over 64 MB back: 513 RLE blocks of 128 KB, each its
# own byte, then a match of 3 at offset 2**26 + 5 (offset code 26, its 26
# bits 8), in a window of 72 MB.
far = b''.join(struct.pack('<I', 1 << 17 << 3 | 2)[:3] + bytes([i * 7 % 256]) for i in range(513))
seqs = b'\x00\x01' + bytes([1 << 6 | 1 << 4 | 1 << 2, 0, 26, 0]) + struct.pack('<I', 1 << 26 | 8)
far += struct.pack('<I', len(seqs) << 3 | 5)[:3] + seqs
add('offset over 64 MB', struct.pack('<IBB', 0xFD2FB528, 0, 16 << 3 | 1) + far, 513 * (1 << 17) + 3)

# 32512 sequences in a block, the most of the 2-byte count: its 3-byte
# form, each a match of 3 at a repeat offset (RLE tables, no bits).
raw = struct.pack('<I', 8 << 3 | 0)[:3] + b'abcdefgh'
seqs = b'\x00' + b'\xff\x00\x00' + bytes([1 << 6 | 1 << 4 | 1 << 2]) + b'\x00\x00\x00' + b'\x01'
add('32512 sequences', struct.pack('<IB', 0xFD2FB528, 0) + bytes([10 << 3]) + raw + struct.pack('<I', len(seqs) << 3 | 4 | 1)[:3] + seqs, 8 + 3 * 32512)

missing = EVERY - seen
assert not missing, f'no frame has: {", ".join(sorted(missing))}'
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, 'zstd.bin'), 'wb') as f:
    f.write(frames)
with open(os.path.join(here, 'zstd.json'), 'w') as f:
    json.dump(cases, f, indent=0)
    f.write('\n')
print(len(cases), 'frames,', len(frames), 'bytes in', os.path.join(here, 'zstd.bin'))
