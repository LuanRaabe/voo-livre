import unittest

import numpy as np

from organic import symmetrize_pigeon


BONES = ['body', 'head', 'wingRInner', 'wingROuter', 'wingLInner',
         'wingLOuter', 'tail', 'legR', 'legL']


class SymmetrizePigeonTests(unittest.TestCase):
    def test_mirrors_geometry_colors_and_skin_weights(self):
        verts = np.array([
            [0.50, 0.0, 0.0], [-0.46, 0.0, 0.02],
            [0.90, 0.1, 0.2], [-0.88, 0.1, 0.2],
            [0.25, 0.3, 0.4], [-0.27, 0.3, 0.4],
            [0.0, 0.3, 0.4],
            [0.35, 0.2, 0.3], [-0.35, 0.2, 0.3],
        ])
        colors = np.arange(27, dtype=float).reshape(9, 3)
        weights = np.zeros((9, len(BONES)))
        weights[0, [0, 2]] = [0.2, 0.8]
        weights[1, [0, 4]] = [0.2, 0.8]
        weights[2, [2, 3]] = [0.3, 0.7]
        weights[3, [4, 5]] = [0.3, 0.7]
        weights[4, 0] = 1
        weights[5, 0] = 1
        weights[6, 0] = 1
        weights[7, 2] = 1
        weights[8, 1] = 1

        result, result_colors, result_weights, pairs = symmetrize_pigeon(
            verts, colors, weights, BONES)

        np.testing.assert_allclose(result[0], [-result[1, 0], *result[1, 1:]])
        np.testing.assert_allclose(result[2], [-result[3, 0], *result[3, 1:]])
        np.testing.assert_allclose(result[4], [-result[5, 0], *result[5, 1:]])
        np.testing.assert_allclose(result[7], [-result[8, 0], *result[8, 1:]])
        np.testing.assert_allclose(result_colors[0], result_colors[1])
        np.testing.assert_allclose(result_colors[2], result_colors[3])
        np.testing.assert_allclose(result_colors[4], result_colors[5])
        np.testing.assert_allclose(result_colors[7], result_colors[8])
        mirror_bone = [0, 1, 4, 5, 2, 3, 6, 8, 7]
        np.testing.assert_allclose(result_weights[0], result_weights[1, mirror_bone])
        np.testing.assert_allclose(result_weights[2], result_weights[3, mirror_bone])
        np.testing.assert_allclose(result_weights[7], result_weights[8, mirror_bone])
        np.testing.assert_array_equal(result[6], verts[6])
        self.assertEqual(pairs, 4)


if __name__ == '__main__':
    unittest.main()
