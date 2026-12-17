# The fixtures of test/parquet.test.mjs, from made-up data with a fixed
# seed: a small Parquet file with the kinds of columns Overture Maps has,
# without compression (its first row group also with ZSTD, as Overture's
# files are), and the rows and statistics pyarrow reads from it.
#
#   python3 -m venv /tmp/v && /tmp/v/bin/pip install pyarrow shapely
#   /tmp/v/bin/python test/data/make.py
import base64, json, random, pathlib
import pyarrow as pa, pyarrow.parquet as pq, shapely

HERE = pathlib.Path(__file__).parent
rng = random.Random(7)

TYPE = pa.schema([
    ('id', pa.string()),
    ('version', pa.int32(), False),
    ('bbox', pa.struct([('xmin', pa.float32()), ('xmax', pa.float32()), ('ymin', pa.float32()), ('ymax', pa.float32())])),
    ('names', pa.struct([
        ('primary', pa.string()),
        ('common', pa.map_(pa.string(), pa.string())),
        ('rules', pa.list_(pa.struct([('variant', pa.string()), ('language', pa.string()), ('value', pa.string()),
                                      ('between', pa.list_(pa.float64()))]))),
    ])),
    ('class', pa.string()),
    ('tags', pa.list_(pa.string())),
    ('source_tags', pa.map_(pa.string(), pa.string())),
    ('height', pa.float64()),
    ('num_floors', pa.int32()),
    ('count', pa.uint32()),
    ('big', pa.int64()),
    ('is_salt', pa.bool_()),
    ('code', pa.binary(4)),
    ('geometry', pa.binary()),
])


def maybe(p, f):
    return f() if rng.random() < p else None


def word():
    return ''.join(rng.choice('abcdefghijklmnopqrstuvwxyzéü') for _ in range(rng.randint(1, 8)))


def names():
    pick = rng.randint(0, 6)
    if pick == 0:
        return None
    if pick == 1:
        return {'primary': None, 'common': None, 'rules': None}
    if pick == 2:
        return {'primary': word(), 'common': [], 'rules': []}
    common = [(rng.choice(['en', 'nl', 'fr', 'de']) + str(i), maybe(0.8, word)) for i in range(rng.randint(1, 3))]
    rules = [maybe(0.85, lambda: {'variant': maybe(0.8, lambda: rng.choice(['common', 'official', 'alternate'])),
                                  'language': maybe(0.5, lambda: rng.choice(['nl', 'fy'])), 'value': maybe(0.9, word),
                                  'between': maybe(0.7, lambda: [maybe(0.9, lambda: round(rng.random(), 3)) for _ in range(rng.randint(0, 2))])})
             for _ in range(rng.randint(0, 3))]
    return {'primary': maybe(0.9, word), 'common': maybe(0.8, lambda: common), 'rules': rules}


def geometry(x, y):
    pick = rng.randint(0, 2)
    if pick == 0:
        return shapely.Point(x, y)
    if pick == 1:
        return shapely.LineString([(x + i * 0.01, y + rng.random() * 0.01) for i in range(rng.randint(2, 5))])
    return shapely.box(x, y, x + 0.01, y + 0.01)


def row(i):
    x, y = i / 32 + rng.random() * 0.01, 50 + rng.random()
    g = geometry(x, y)
    x0, y0, x1, y1 = g.bounds
    return {
        'id': f'08b1{i:04d}{rng.getrandbits(40):010x}',
        'version': rng.randint(0, 3),
        'bbox': maybe(0.97, lambda: {'xmin': x0, 'xmax': x1, 'ymin': y0, 'ymax': y1}),
        'names': names(),
        'class': maybe(0.8, lambda: rng.choice(['residential', 'house', 'church', '\ufeffgarage'])),
        'tags': maybe(0.8, lambda: [maybe(0.8, word) for _ in range(rng.randint(0, 3))]),
        'source_tags': maybe(0.7, lambda: [(k, maybe(0.8, word)) for k in rng.sample(['man_made', 'tower:type', 'height', 'power'], rng.randint(0, 3))]),
        'height': maybe(0.6, lambda: round(rng.uniform(2, 60), 2)),
        'num_floors': maybe(0.5, lambda: rng.randint(-2, 40)),
        'count': rng.randint(0, 2 ** 32 - 1),
        'big': maybe(0.9, lambda: rng.choice([rng.randint(-1000, 1000), 2 ** 60 + rng.randint(0, 99), -(2 ** 55) - 7, 2 ** 53 - 1])),
        'is_salt': maybe(0.7, lambda: rng.random() < 0.5),
        'code': maybe(0.8, lambda: bytes(rng.getrandbits(8) for _ in range(4))),
        'geometry': shapely.to_wkb(g, flavor='iso'),
    }


def plain(v):
    """Bytes and integers past 2^53 in a form JSON keeps."""
    if isinstance(v, bytes):
        return {'$bytes': base64.b64encode(v).decode()}
    if isinstance(v, int) and not isinstance(v, bool) and abs(v) > 2 ** 53:
        return {'$int64': str(v)}
    if isinstance(v, dict):
        return {k: plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [plain(x) for x in v]
    return v


table = pa.Table.from_pylist([row(i) for i in range(48)], schema=TYPE)
# Small pages and dictionaries: several pages a column chunk, and ids that
# fall back from their dictionary to PLAIN pages. GeoParquet's metadata, as
# Overture's files have, instead of pyarrow's copy of the schema.
GEO = {'geo': json.dumps({'version': '1.1.0', 'primary_column': 'geometry', 'columns': {'geometry': {'encoding': 'WKB', 'geometry_types': []}}})}
def write(rows, name, compression):
    with pq.ParquetWriter(HERE / name, TYPE, compression=compression, store_schema=False, data_page_size=128,
                          write_batch_size=8, dictionary_pagesize_limit=128) as w:
        w.write_table(rows, row_group_size=16)
        w.add_key_value_metadata(GEO)
write(table, 'overture.parquet', 'none')
write(table.slice(0, 16), 'overture.zstd.parquet', 'zstd')

f = pq.ParquetFile(HERE / 'overture.parquet')
m = f.metadata
leaves = [{'name': m.schema.column(i).path, 'type': m.schema.column(i).physical_type,
           'def': m.schema.column(i).max_definition_level, 'rep': m.schema.column(i).max_repetition_level} for i in range(m.num_columns)]
groups = []
for g in range(m.num_row_groups):
    stats = {}
    for i in range(m.num_columns):
        s = m.row_group(g).column(i).statistics
        stats[m.schema.column(i).path] = plain({'min': s.min, 'max': s.max, 'nulls': s.null_count} if s.has_min_max else {'nulls': s.null_count})
    groups.append({'rows': plain(f.read_row_group(g).to_pylist()), 'stats': stats})
json.dump({'numRows': m.num_rows, 'createdBy': m.created_by, 'leaves': leaves, 'groups': groups},
          open(HERE / 'overture.json', 'w'), ensure_ascii=False, separators=(',', ':'))
