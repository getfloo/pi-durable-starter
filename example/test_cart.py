import unittest
from cart import line_total


class CartTests(unittest.TestCase):
    def test_empty_line(self):
        self.assertEqual(line_total(15, 0), 0)

    def test_multiple_units(self):
        self.assertEqual(line_total(15, 3), 45)
