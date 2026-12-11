/**
 * The parts of CSS that the reader of HTML knows: the declarations of a `style` attribute, a
 * color, and a length. The reader has no style sheets and no cascade.
 */

/** The most characters of a `style` attribute that the reader reads. */
const MAX_STYLE = 10000;

/**
 * The declarations of a `style` attribute: the name of each property in small letters, and its
 * value without `!important`. A later declaration of a property replaces an earlier one.
 */
export function declarations(text: string | undefined): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  if (text === undefined || text.length > MAX_STYLE) {
    return found;
  }
  let start = 0;
  let depth = 0;
  let quote = '';
  for (let index = 0; index <= text.length; index += 1) {
    const char = index === text.length ? ';' : text[index];
    if (quote !== '') {
      if (char === '\\') {
        index += 1;
      } else if (char === quote) {
        quote = '';
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(') {
      depth += 1;
    } else if (char === ')') {
      depth = Math.max(0, depth - 1);
    } else if (char === ';' && (depth === 0 || index === text.length)) {
      const declaration = text.slice(start, index);
      const colon = declaration.indexOf(':');
      if (colon > 0) {
        const name = declaration.slice(0, colon).trim().toLowerCase();
        const value = declaration
          .slice(colon + 1)
          .replace(/!\s*important\s*$/i, '')
          .trim();
        if (name !== '' && value !== '') {
          found.set(name, value);
        }
      }
      start = index + 1;
    }
  }
  return found;
}

// The named colors of CSS Color Module Level 4.
const NAMED: ReadonlyMap<string, string> = new Map(
  (
    'aliceblue:F0F8FF antiquewhite:FAEBD7 aqua:00FFFF aquamarine:7FFFD4 azure:F0FFFF ' +
    'beige:F5F5DC bisque:FFE4C4 black:000000 blanchedalmond:FFEBCD blue:0000FF blueviolet:8A2BE2 ' +
    'brown:A52A2A burlywood:DEB887 cadetblue:5F9EA0 chartreuse:7FFF00 chocolate:D2691E ' +
    'coral:FF7F50 cornflowerblue:6495ED cornsilk:FFF8DC crimson:DC143C cyan:00FFFF ' +
    'darkblue:00008B darkcyan:008B8B darkgoldenrod:B8860B darkgray:A9A9A9 darkgreen:006400 ' +
    'darkgrey:A9A9A9 darkkhaki:BDB76B darkmagenta:8B008B darkolivegreen:556B2F darkorange:FF8C00 ' +
    'darkorchid:9932CC darkred:8B0000 darksalmon:E9967A darkseagreen:8FBC8F darkslateblue:483D8B ' +
    'darkslategray:2F4F4F darkslategrey:2F4F4F darkturquoise:00CED1 darkviolet:9400D3 ' +
    'deeppink:FF1493 deepskyblue:00BFFF dimgray:696969 dimgrey:696969 dodgerblue:1E90FF ' +
    'firebrick:B22222 floralwhite:FFFAF0 forestgreen:228B22 fuchsia:FF00FF gainsboro:DCDCDC ' +
    'ghostwhite:F8F8FF gold:FFD700 goldenrod:DAA520 gray:808080 green:008000 greenyellow:ADFF2F ' +
    'grey:808080 honeydew:F0FFF0 hotpink:FF69B4 indianred:CD5C5C indigo:4B0082 ivory:FFFFF0 ' +
    'khaki:F0E68C lavender:E6E6FA lavenderblush:FFF0F5 lawngreen:7CFC00 lemonchiffon:FFFACD ' +
    'lightblue:ADD8E6 lightcoral:F08080 lightcyan:E0FFFF lightgoldenrodyellow:FAFAD2 ' +
    'lightgray:D3D3D3 lightgreen:90EE90 lightgrey:D3D3D3 lightpink:FFB6C1 lightsalmon:FFA07A ' +
    'lightseagreen:20B2AA lightskyblue:87CEFA lightslategray:778899 lightslategrey:778899 ' +
    'lightsteelblue:B0C4DE lightyellow:FFFFE0 lime:00FF00 limegreen:32CD32 linen:FAF0E6 ' +
    'magenta:FF00FF maroon:800000 mediumaquamarine:66CDAA mediumblue:0000CD mediumorchid:BA55D3 ' +
    'mediumpurple:9370DB mediumseagreen:3CB371 mediumslateblue:7B68EE mediumspringgreen:00FA9A ' +
    'mediumturquoise:48D1CC mediumvioletred:C71585 midnightblue:191970 mintcream:F5FFFA ' +
    'mistyrose:FFE4E1 moccasin:FFE4B5 navajowhite:FFDEAD navy:000080 oldlace:FDF5E6 olive:808000 ' +
    'olivedrab:6B8E23 orange:FFA500 orangered:FF4500 orchid:DA70D6 palegoldenrod:EEE8AA ' +
    'palegreen:98FB98 paleturquoise:AFEEEE palevioletred:DB7093 papayawhip:FFEFD5 ' +
    'peachpuff:FFDAB9 peru:CD853F pink:FFC0CB plum:DDA0DD powderblue:B0E0E6 purple:800080 ' +
    'rebeccapurple:663399 red:FF0000 rosybrown:BC8F8F royalblue:4169E1 saddlebrown:8B4513 ' +
    'salmon:FA8072 sandybrown:F4A460 seagreen:2E8B57 seashell:FFF5EE sienna:A0522D silver:C0C0C0 ' +
    'skyblue:87CEEB slateblue:6A5ACD slategray:708090 slategrey:708090 snow:FFFAFA ' +
    'springgreen:00FF7F steelblue:4682B4 tan:D2B48C teal:008080 thistle:D8BFD8 tomato:FF6347 ' +
    'turquoise:40E0D0 violet:EE82EE wheat:F5DEB3 white:FFFFFF whitesmoke:F5F5F5 yellow:FFFF00 ' +
    'yellowgreen:9ACD32 '
  )
    .trim()
    .split(' ')
    .map((item): [string, string] => [item.slice(0, item.indexOf(':')), `#${item.slice(-6)}`]),
);

const HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const FUNCTION = /^(rgba?|hsla?)\(([^()]*)\)$/i;

function hex(value: number): string {
  return Math.round(Math.min(255, Math.max(0, value)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

/** A color on a white page: the part of the color that the alpha value gives. */
function onWhite(red: number, green: number, blue: number, alpha: number): string | null {
  if (!(alpha > 0)) {
    return null;
  }
  const part = Math.min(1, alpha);
  const mix = (channel: number) => channel * part + 255 * (1 - part);
  return `#${hex(mix(red))}${hex(mix(green))}${hex(mix(blue))}`;
}

/** A number of a color function: a number, or a percent of `whole`. */
function channel(text: string, whole: number): number {
  const value = Number.parseFloat(text);
  return text.endsWith('%') ? (value / 100) * whole : value;
}

function hueToChannel(p: number, q: number, turn: number): number {
  const t = turn < 0 ? turn + 1 : turn > 1 ? turn - 1 : turn;
  if (t < 1 / 6) {
    return p + (q - p) * 6 * t;
  }
  if (t < 1 / 2) {
    return q;
  }
  return t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
}

/**
 * Reads a color of CSS. Returns `#RRGGBB`, `null` for a color that is fully transparent, and
 * `undefined` for a value that the reader does not know. A color with an alpha value becomes its
 * color on a white page.
 */
export function colorOf(text: string | undefined): string | null | undefined {
  if (text === undefined) {
    return undefined;
  }
  const value = text.trim().toLowerCase();
  if (value === 'transparent') {
    return null;
  }
  const named = NAMED.get(value);
  if (named !== undefined) {
    return named;
  }
  if (HEX.test(value)) {
    const digits = value.length < 6 ? value.slice(1).replace(/./g, '$&$&') : value.slice(1);
    const part = (place: number) => Number.parseInt(digits.slice(place, place + 2), 16);
    return onWhite(part(0), part(2), part(4), digits.length === 8 ? part(6) / 255 : 1);
  }
  const call = FUNCTION.exec(value);
  if (call === null) {
    return undefined;
  }
  const parts = call[2].split(/[\s,/]+/).filter((part) => part !== '');
  if (parts.length < 3 || parts.length > 4) {
    return undefined;
  }
  const alpha = parts.length === 4 ? channel(parts[3], 1) : 1;
  let red: number;
  let green: number;
  let blue: number;
  if (call[1].startsWith('rgb')) {
    red = channel(parts[0], 255);
    green = channel(parts[1], 255);
    blue = channel(parts[2], 255);
  } else {
    const hue = (((Number.parseFloat(parts[0]) % 360) + 360) % 360) / 360;
    const saturation = Math.min(1, Math.max(0, channel(parts[1], 1)));
    const lightness = Math.min(1, Math.max(0, channel(parts[2], 1)));
    const q =
      lightness < 0.5
        ? lightness * (1 + saturation)
        : lightness + saturation - lightness * saturation;
    const p = 2 * lightness - q;
    red = hueToChannel(p, q, hue + 1 / 3) * 255;
    green = hueToChannel(p, q, hue) * 255;
    blue = hueToChannel(p, q, hue - 1 / 3) * 255;
  }
  if (![red, green, blue, alpha].every(Number.isFinite)) {
    return undefined;
  }
  return onWhite(red, green, blue, alpha);
}

const NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i;

/** Points for one unit of each absolute length of CSS. */
const UNITS: ReadonlyMap<string, number> = new Map([
  ['pt', 1],
  ['px', 0.75],
  ['in', 72],
  ['cm', 72 / 2.54],
  ['mm', 72 / 25.4],
  ['pc', 12],
  ['q', 72 / 101.6],
]);

/** The number and the unit of a value of CSS, or `null`. The unit has small letters. */
export function numberOf(text: string | undefined): { value: number; unit: string } | null {
  const match = text === undefined ? null : NUMBER.exec(text.trim());
  if (match === null) {
    return null;
  }
  const value = Number.parseFloat(match[1]);
  return Number.isFinite(value) ? { value, unit: match[2].toLowerCase() } : null;
}

/**
 * A length of CSS in points, or `undefined` for a value that is no length. `em` is the font size
 * of the element in points, and `root` is the font size of the document. A number without a unit
 * is a length only when it is 0.
 */
export function lengthOf(text: string | undefined, em: number, root: number): number | undefined {
  const number = numberOf(text);
  if (number === null) {
    return undefined;
  }
  const { value, unit } = number;
  if (unit === '') {
    return value === 0 ? 0 : undefined;
  }
  if (unit === 'em') {
    return value * em;
  }
  if (unit === 'rem') {
    return value * root;
  }
  if (unit === 'ex' || unit === 'ch') {
    return value * em * 0.5;
  }
  const points = UNITS.get(unit);
  return points === undefined ? undefined : value * points;
}
