// Writes the logo of the package: `assets/logo.svg`, a picture of pixels.
//   node scripts/makeLogo.mjs
// Each character of a grid below is one pixel, and `.` is an empty pixel. The picture has its
// own background, so it looks the same on a light page and on a dark page.
import fs from 'node:fs';
import path from 'node:path';

/** The colors of the pixels, by the character of a grid. */
const COLORS = {
  B: '#17172E', // The background
  b: '#22224A', // A dot of the background
  P: '#F7F3E3', // The page
  F: '#BEB9A3', // The fold of the page
  L: '#A9A6B8', // A line of text on the page
  R: '#E5383B', // The label of the page
  W: '#FFFFFF', // The letters of the label
  S: '#D5DCE8', // The light edge of the anvil
  A: '#8D99AE', // The anvil
  D: '#56607A', // The shadow of the anvil
  Y: '#FFD166', // A spark
  O: '#F78C1E', // A hot spark
  T: '#F7F3E3', // The word "smith"
  t: '#0B0B1A', // The shadow of the word
};

// The page stands on the anvil, with sparks at its foot. 26 pixels wide.
const ICON = [
  '.........PPPPPPPPP........',
  '.........PPPPPPPPPF.......',
  '.....Y...PPPPPPPPPFF....O.',
  '.........PPPPPPPPPFFF.....',
  '.........PPPPPPPPPPPPP....',
  '..O......PLLLLLLLLPPPP..Y.',
  '.........PPPPPPPPPPPPP....',
  '.........RRRRRRRRRRRRR....',
  '......Y..RWWWRWWRRWWWR....',
  '.........RWRWRWRWRWRRR..O.',
  '...Y.....RWWWRWRWRWWRR....',
  '.........RWRRRWRWRWRRR....',
  '.......O.RWRRRWWRRWRRR...Y',
  '.........RRRRRRRRRRRRR....',
  '.....Y...PPPPPPPPPPPPP.O..',
  '........YPPPPPPPPPPPPPY...',
  '......YOOOOOOOOOOOOOOOOOY.',
  '......SSSSSSSSSSSSSSSSSSS.',
  '.SAAAAAAAAAAAAAAAAAAAAAAAA',
  '...AAAAAAAAAAAAAAAAAAAAAAA',
  '......AAAAAAAAAAAAAAAAAAD.',
  '.........DDDDDDDDDDDDD....',
  '..........AAAAAAAAAAA.....',
  '..........AAAAAAAAAAA.....',
  '.........AAAAAAAAAAAAA....',
  '.......SSSSSSSSSSSSSSSSS..',
  '......AAAAAAAAAAAAAAAAAAA.',
  '......DDDDDDDDDDDDDDDDDDD.',
];

/** The letters of the name: 9 rows, with 2 rows above the small letters and 2 rows below. */
const LETTERS = {
  p: ['.....', '.....', '####.', '#...#', '#...#', '#...#', '####.', '#....', '#....'],
  d: ['....#', '....#', '.####', '#...#', '#...#', '#...#', '.####', '.....', '.....'],
  f: ['..##', '.#..', '####', '.#..', '.#..', '.#..', '.#..', '....', '....'],
  s: ['.....', '.....', '.####', '#....', '.###.', '....#', '####.', '.....', '.....'],
  m: ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#.#.#', '#.#.#', '.....', '.....'],
  i: ['#', '.', '#', '#', '#', '#', '#', '.', '.'],
  t: ['.#..', '.#..', '####', '.#..', '.#..', '.#..', '..##', '....', '....'],
  h: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '#...#', '.....', '.....'],
};

/** The small letters of the line below the name: 5 rows. */
const SMALL = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  J: ['..#', '..#', '..#', '#.#', '.#.'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  ' ': ['..', '..', '..', '..', '..'],
};

const WIDTH = 158;
const HEIGHT = 40;
/** One pixel of a letter has this many pixels of the picture on each side. */
const LETTER_SCALE = 2;
const pixels = Array.from({ length: HEIGHT }, () => Array.from({ length: WIDTH }, () => 'B'));

const set = (x, y, color) => {
  if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) {
    pixels[y][x] = color;
  }
};

// The corners of the background have steps.
for (const [x, y] of [
  [0, 0],
  [1, 0],
  [0, 1],
]) {
  for (const [px, py] of [
    [x, y],
    [WIDTH - 1 - x, y],
    [x, HEIGHT - 1 - y],
    [WIDTH - 1 - x, HEIGHT - 1 - y],
  ]) {
    pixels[py][px] = '.';
  }
}
// The dots of the background, at fixed places.
for (let y = 3; y < HEIGHT - 2; y += 5) {
  for (let x = 4 + ((y * 7) % 9); x < WIDTH - 3; x += 11) {
    set(x, y, 'b');
  }
}

const iconX = 5;
const iconY = (HEIGHT - ICON.length) / 2;
ICON.forEach((row, y) => {
  [...row].forEach((color, x) => {
    if (color !== '.') {
      set(iconX + x, iconY + y, color);
    }
  });
});

/** Draws a word with the letters of a font, and returns the x after it. */
function word(text, font, scale, x, y, color) {
  let at = x;
  for (const letter of text) {
    const rows = font[letter];
    rows.forEach((row, rowIndex) => {
      [...row].forEach((mark, column) => {
        if (mark === '#') {
          for (let dy = 0; dy < scale; dy += 1) {
            for (let dx = 0; dx < scale; dx += 1) {
              set(at + column * scale + dx, y + rowIndex * scale + dy, color);
            }
          }
        }
      });
    });
    at += (rows[0].length + 1) * scale;
  }
  return at;
}

/** Draws the name: "pdf" in the color of the label, then "smith". */
function drawName(x, y, first, second) {
  word('smith', LETTERS, LETTER_SCALE, word('pdf', LETTERS, LETTER_SCALE, x, y, first), y, second);
}

const wordX = iconX + ICON[0].length + 6;
const wordY = 7;
// The shadow first, one pixel down and to the right.
drawName(wordX + 1, wordY + 1, 't', 't');
drawName(wordX, wordY, 'R', 'T');
word('TAGGED PDF FROM JSON OR HTML', SMALL, 1, wordX, wordY + 9 * LETTER_SCALE + 2, 'A');

// One rectangle for each run of pixels with the same color in a row.
const rects = [];
pixels.forEach((row, y) => {
  let x = 0;
  while (x < WIDTH) {
    const color = row[x];
    let end = x + 1;
    while (end < WIDTH && row[end] === color) {
      end += 1;
    }
    if (color !== '.') {
      rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${COLORS[color]}"/>`);
    }
    x = end;
  }
});

const SCALE = 6;
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH * SCALE}" height="${HEIGHT * SCALE}" viewBox="0 0 ${WIDTH} ${HEIGHT}" shape-rendering="crispEdges" role="img" aria-labelledby="title">`,
  '<title id="title">pdfsmith: a page with the label PDF on an anvil</title>',
  ...rects,
  '</svg>',
  '',
].join('\n');

const file = path.resolve(import.meta.dirname, '..', 'assets', 'logo.svg');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, svg);
