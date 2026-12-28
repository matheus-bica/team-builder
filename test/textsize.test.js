const test = require('node:test');
const assert = require('node:assert/strict');
const { NORMAL, firstWindow, nextSize, sizesFor, windowFor, zoomFor } = require('../src/textsize');

test('text size: grows with the window, but not when only one side is stretched', () => {
  assert.deepEqual([NORMAL, { width: 1030, height: 480 }, { width: 2200, height: 1560 }, { width: 3000, height: 780 }, { width: 9000, height: 9000 }].map((w) => zoomFor(w, 'auto')), [1, 1, 2, 1, 4]);
});

test('text size: a chosen size is where it starts, and the window makes it grow and shrink from there', () => {
  const base = windowFor(NORMAL, 1.5), times = (n) => ({ width: base.width * n, height: base.height * n });
  assert.deepEqual([1, 1.2, 2, 0.8, 9].map((n) => zoomFor(times(n), 1.5, base)), [1.5, 1.8, 3, 1.2, 4]);
  const large = { width: 2200, height: 1560 };
  assert.deepEqual([zoomFor(large, 1, large), zoomFor({ width: 3300, height: 2340 }, 1, large)], [1, 1.5]); // a small size in a large window: room for more players
});

test('text size: a chosen size needs a window it fits in', () => {
  assert.deepEqual([zoomFor(NORMAL, 2, NORMAL), zoomFor(windowFor(NORMAL, 2), 2, windowFor(NORMAL, 2)), windowFor(windowFor(NORMAL, 2), 1.5)], [1.05, 2, { width: 2060, height: 960 }]);
  assert.deepEqual([{ width: 1920, height: 1040 }, { width: 3840, height: 2120 }, { width: 7680, height: 4280 }, { width: 900, height: 400 }].map((s) => sizesFor(s).at(-1)), [1.75, 3, 4, 1]);
  const sizes = sizesFor({ width: 3840, height: 2120 });
  assert.deepEqual([nextSize(sizes, 1.1, 1), nextSize(sizes, 1.1, -1), nextSize(sizes, 3, 1), nextSize(sizes, 1, -1)], [1.25, 1, 3, 1]);
});

test('text size: the first window is normal on common screens and larger on 4K and 8K without scaling', () => {
  assert.deepEqual([{ width: 1920, height: 1040 }, { width: 3840, height: 2120 }, { width: 7680, height: 4280 }].map((s) => zoomFor(firstWindow(s), 'auto')), [1, 1.6, 3.25]);
});
