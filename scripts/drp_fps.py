#!/usr/bin/env python3
# 改 .drp 里的「播放帧率」：python3 drp_fps.py in.drp out.drp 30      （要 Python 3.14，用到自带的 zstd；原文件不动）
# 为什么要它：脚本建的达芬奇工程，时间线是 30 帧，播放帧率却停在 24，一播就慢。SetSetting('timelinePlaybackFrameRate', …) 一律返回 False（21.1 实测）。
# 用法：ExportProject 导出 drp → 跑这个 → ImportProject 导回来 → GetSetting 读一遍，应该是 '30'。
# 格式（21.1 实测）：project.xml 的 SM_Config.FieldsBlob 是十六进制的 Qt 条目表，SetupBA 那条 = 0x81 + zstd 帧，解出来是 protobuf：
#   字段 15 = 时间线帧率×2（varint），字段 248 = 播放帧率（float32，没有这个字段就是 24）。别的版本格式可能会变，对不上时会直接报错。
import re, struct, sys, zipfile
import compression.zstd as z

FIXED = {1: 1, 2: 4, 3: 4, 4: 8, 5: 8, 6: 8}

def rd_u32(b, i): return struct.unpack('>I', b[i:i+4])[0], i + 4

def split_blob(b):
    ver, i = rd_u32(b, 0)
    n, i = rd_u32(b, i)
    ents = []
    for _ in range(n):
        nl, i = rd_u32(b, i); name = b[i:i+nl].decode('utf-16-be'); i += nl
        typ, i = rd_u32(b, i); null = b[i]; i += 1
        if typ == 0x0c:  # QByteArray：u32 长度 + 内容
            ln, i = rd_u32(b, i); content = b[i:i+ln]; i += ln
        else:            # 定长：bool 1、int/uint 4、longlong/ulonglong/double 8
            ln = FIXED[typ]; content = b[i:i+ln]; i += ln
        ents.append([name, typ, null, content])
    assert i == len(b), (i, len(b))
    return ver, ents

def join_blob(ver, ents):
    out = struct.pack('>II', ver, len(ents))
    for name, typ, null, content in ents:
        nb = name.encode('utf-16-be')
        out += struct.pack('>I', len(nb)) + nb + struct.pack('>I', typ) + bytes([null])
        out += (struct.pack('>I', len(content)) + content) if typ == 0x0c else content
    return out

def unpack_setup(c):
    one, i = rd_u32(c, 0); L, i = rd_u32(c, i)
    assert one == 1 and c[i] == 0x81 and len(c) == 8 + L, (one, c[i], len(c), L)
    return z.decompress(c[i+1:])

def pack_setup(raw):
    frame = z.compress(raw)
    body = b'\x81' + frame
    return struct.pack('>II', 1, len(body)) + body

def varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 0x7f) << s; s += 7
        if c < 0x80: return r, i

def enc_varint(v):
    o = b''
    while True:
        c = v & 0x7f; v >>= 7
        if v: o += bytes([c | 0x80])
        else: return o + bytes([c])

def top_fields(raw):
    """[(field, wiretype, start, end, value_or_None)]，只拆最外层。"""
    i, out = 0, []
    while i < len(raw):
        st = i
        key, i = varint(raw, i); f, wt = key >> 3, key & 7
        if wt == 0: v, i = varint(raw, i)
        elif wt == 1: v = struct.unpack('<d', raw[i:i+8])[0]; i += 8
        elif wt == 5: v = struct.unpack('<f', raw[i:i+4])[0]; i += 4
        elif wt == 2: n, i = varint(raw, i); v = None; i += n
        else: raise ValueError('wiretype %d at %d' % (wt, st))
        out.append((f, wt, st, i, v))
    assert i == len(raw)
    return out

def set_field(raw, f, wt, payload):
    flds = top_fields(raw)
    new = enc_varint((f << 3) | wt) + payload
    for (ff, w, s, e, v) in flds:
        if ff == f:
            return raw[:s] + new + raw[e:]
    for (ff, w, s, e, v) in flds:
        if ff > f:
            return raw[:s] + new + raw[s:]
    return raw + new

def show(raw):
    d = {f: v for f, w, s, e, v in top_fields(raw)}
    tl = d.get(15); pb = d.get(248)
    return {'timeline_fps': (tl / 2 if tl else 24.0), 'playback_fps': (pb if pb else 24.0), 'f15': tl, 'f248': pb}

if len(sys.argv) != 4:
    sys.exit('用法：python3 drp_fps.py in.drp out.drp 30')
src, dst, fps = sys.argv[1], sys.argv[2], float(sys.argv[3])
zi = zipfile.ZipFile(src)
x = zi.read('project.xml').decode('utf-8')
pat = re.compile(r'(<SM_Config DbId="[^"]+">\s*<FieldsBlob>)([0-9a-f]+)(</FieldsBlob>)')
m = pat.search(x)
blob = bytes.fromhex(m.group(2))
ver, ents = split_blob(blob); assert join_blob(ver, ents) == blob
k = [e[0] for e in ents].index('SetupBA')
raw = unpack_setup(ents[k][3]); print('before', show(raw))
raw2 = set_field(raw, 248, 5, struct.pack('<f', fps)); print('after ', show(raw2))
ents[k][3] = pack_setup(raw2)
x2 = x[:m.start(2)] + join_blob(ver, ents).hex() + x[m.end(2):]
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as zo:
    for info in zi.infolist():
        data = zi.read(info.filename)
        if info.filename == 'project.xml': data = x2.encode('utf-8')
        name = info.filename
        if not (info.flag_bits & 0x800):
            try: name = name.encode('cp437').decode('utf-8')
            except UnicodeError: pass
        ni = zipfile.ZipInfo(name, info.date_time); ni.compress_type = zipfile.ZIP_DEFLATED; ni.external_attr = info.external_attr
        zo.writestr(ni, data)
print([i.filename for i in zipfile.ZipFile(dst).infolist()])
