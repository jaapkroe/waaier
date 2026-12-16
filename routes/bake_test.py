# Tests of bake.py's geometry: what lies near a route, building parts and
# unknown roofs. Run in the bake's venv (README.md), from anywhere:
#   python routes/bake_test.py
# Here and not in `make test`: bake.py needs shapely and pyarrow, and the app
# and its tests import no package.
import json, math, os, sys, unittest
import numpy as np
from shapely.geometry import LineString, Point, box

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake


def route(rid):
    """A route's line in metres and its frame, as main() makes them."""
    with open(os.path.join(bake.HERE, '..', 'web', 'roads', rid + '.json')) as f:
        p = bake.route_points(json.load(f))
    local = bake.frame(p['lat'][0], p['lon'][0])
    return local(LineString(list(zip(p['lon'], p['lat'])))), local


def at(lat, lon):
    return {'geom': Point(lon, lat)}


def building(g, **kw):
    b = {'id': kw.pop('id', None), 'g': g, 'class': None, 'subtype': None, 'height': None, 'min_height': None, 'num_floors': None,
         'roof_shape': None, 'roof_height': None, 'facade_color': None, 'roof_color': None, 'facade_material': None, 'roof_material': None, 'names': None}
    b.update(kw)
    return b


class Near(unittest.TestCase):
    def test_east_and_west_reach_as_far_as_north_and_south(self):
        # A road due north at Bled (46.4°): a house 400 m east of it is within
        # 450 m. A buffer in degrees reached only 450 · cos(46.4°) = 310 m there.
        lat0, lon0 = 46.36, 14.11
        local = bake.frame(lat0, lon0)
        line = local(LineString([(lon0, lat0), (lon0, lat0 + 0.01)]))
        east = 400 / (bake.M * math.cos(math.radians(lat0)))
        rows = [at(lat0 + 0.005, lon0 + east), at(lat0 + 0.005, lon0 - east), at(lat0 + 0.005, lon0 + 1.2 * east)]
        self.assertEqual([r['geom'].x for r in bake.close(rows, line, local, 450)], [lon0 + east, lon0 - east])

    def test_a_route_that_crosses_itself_keeps_all_round_it(self):
        # The Cauberg's loop crosses itself, and GEOS lost parts of its buffer:
        # the Haldertoren, a bell tower and the chair lift, 40, 26 and 200 m
        # from the road, were not baked.
        line, local = route('cauberg')
        rows = [at(50.864696, 5.830931), at(50.861108, 5.823273), at(50.859357, 5.832922)]
        self.assertEqual(len(bake.close(rows, line, local, bake.TALL)), 3)
        self.assertEqual(len(bake.close(rows, line, local, np.array([42, 28, 202]))), 3)
        self.assertEqual(len(bake.close(rows, line, local, np.array([37, 24, 197]))), 0)


class Parts(unittest.TestCase):
    def test_a_building_drawn_as_its_parts_is_no_house(self):
        # The Golden Gate's tower: a building 0.01 m high, its parts up to 227 m.
        tower = building(box(0, 0, 10, 30), id='t', height=0.01)
        parts = [{'building_id': 't', 'g': box(0, 0, 10, 12), 'height': 227.0, 'min_height': 0},
                 {'building_id': 't', 'g': box(0, 12, 10, 30), 'height': 13.0, 'min_height': 0, 'facade_color': '#BF4E3B'}]
        left, out = bake.with_parts([tower], parts)
        self.assertEqual(left, [])
        self.assertEqual([p[1:3] + p[5:6] for p in out], [[227.0, 0, ''], [13.0, 0, '#BF4E3B']])

    def test_a_church_whose_tower_alone_is_a_part_keeps_its_nave(self):
        # The Stevenskerk: the church with its tower as a part (5 % of it), and
        # the tower once more as a building of its own, which is left out.
        church = building(box(0, 0, 100, 30), id='c', **{'class': 'church'})
        tower = building(box(-12, 10, 0, 21), id='t2', height=71.0)
        parts = [{'building_id': 'c', 'g': box(-12, 10, 0, 21), 'height': 71.0}]
        left, out = bake.with_parts([church, tower], parts)
        self.assertEqual([b['id'] for b in left], ['c'])
        self.assertEqual(len(out), 1)

    def test_a_part_without_height(self):
        # One part has a height, the other none: that one takes its building's
        # (here from its floors). Parts of which none has a height tell no more
        # than their building, which stays.
        a = building(box(0, 0, 20, 20), id='a', num_floors=4)
        b = building(box(50, 0, 70, 20), id='b')
        parts = [{'building_id': 'a', 'g': box(0, 0, 20, 10), 'height': 30.0},
                 {'building_id': 'a', 'g': box(0, 10, 20, 20)},
                 {'building_id': 'b', 'g': box(50, 0, 70, 20)}]
        left, out = bake.with_parts([a, b], parts)
        self.assertEqual([b['id'] for b in left], ['b'])
        self.assertEqual([p[1] for p in out], [30.0, 13.5])

    def test_a_building_keeps_its_parts_beyond_the_limit(self):
        # Nijmegen's dormitory Talia: the building within 450 m, its 68 m part
        # just beyond. Cut off, the near parts covered too little of it, the
        # building was left out as well, and its tallest part was lost. Now a
        # kept building keeps all its parts; a part of a building that is not
        # kept stays only within the limit itself.
        line = LineString([(0, -500), (0, 500)])
        local = lambda gs: gs
        rows = [{'building_id': 'talia', 'geom': box(412, 0, 430, 20)}, {'building_id': 'talia', 'geom': box(451, 0, 480, 20)},
                {'building_id': 'far', 'geom': box(440, 100, 449, 110)}, {'building_id': 'far', 'geom': box(451, 100, 470, 110)}]
        self.assertEqual([r['g'].bounds[0] for r in bake.parts_of(rows, {'talia'}, line, local, 450)], [412, 451, 440])
        talia = building(box(412, 0, 480, 20), id='talia', num_floors=10)
        for r in rows:
            r.update(height=68.0 if r['g'].bounds[0] == 451 else 38.0)
        left, out = bake.with_parts([talia], bake.parts_of(rows, {'talia'}, line, local, 450)[:2])
        self.assertEqual((left, [p[1] for p in out]), ([], [38.0, 68.0]))


class Houses(unittest.TestCase):
    def test_an_unknown_roof_is_left_to_the_app(self):
        # No roof on the map: '' (the place's roofs), not a gable guessed from
        # the size. A measured height is marked `h`; a guessed one is not.
        line = LineString([(0, -100), (0, 100)])
        small = bake.house(building(box(10, 0, 20, 10)), line)
        big = bake.house(building(box(10, 0, 40, 20), height=9.0, roof_shape='hipped'), line)
        self.assertEqual((small[5], small[6], small[9]), (6.5, '', {}))
        self.assertEqual((big[5], big[6], big[9]), (9.0, 'hipped', {'h': 1}))


if __name__ == '__main__':
    unittest.main()
