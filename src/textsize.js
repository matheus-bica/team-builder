// How large everything in the window is drawn. 1 is the normal size. It grows with the window, from a chosen size or from the normal one ('auto').
const NORMAL = { width: 1100, height: 780 }, LEAST = { width: 1030, height: 480 }; // LEAST: what the layout needs at size 1
const SIZES = [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4], MOST = SIZES.at(-1);

const room = (box, need) => Math.min(box.width / need.width, box.height / need.height);
// In steps of 5%, and never so large that something no longer fits in the window. base: the window in which the size was chosen.
const zoomFor = (window, size, base = NORMAL) => Math.floor(Math.max(1, Math.min(size === 'auto' ? room(window, NORMAL) : size * room(window, base), room(window, LEAST), MOST)) * 20 + 1e-6) / 20;
const sizesFor = (screen) => SIZES.filter((size) => size === 1 || size <= room(screen, LEAST));
// The window for a chosen size. It only grows, so choosing back and forth does not keep changing it.
const windowFor = (window, size) => ({ width: Math.max(window.width, Math.ceil(LEAST.width * size)), height: Math.max(window.height, Math.ceil(LEAST.height * size)) });
// The first window on a large screen without scaling in Windows, such as 4K or 8K, starts larger too.
const firstWindow = (screen) => { const size = Math.max(1, Math.min(room(screen, NORMAL) * 0.6, MOST)); return { width: Math.round(NORMAL.width * size), height: Math.round(NORMAL.height * size) }; };
// One step larger (1) or smaller (-1) than what is shown now.
const nextSize = (sizes, now, by) => (by > 0 ? sizes.find((size) => size > now + 0.01) : sizes.findLast((size) => size < now - 0.01)) ?? (by > 0 ? sizes.at(-1) : sizes[0]);

module.exports = { LEAST, NORMAL, SIZES, firstWindow, nextSize, sizesFor, windowFor, zoomFor };
