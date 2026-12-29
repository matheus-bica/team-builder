// The game and the two sites spell dungeons, bosses, realms and specs slightly differently.
const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
module.exports = { plain };
