import { describe, expect, test } from 'vitest';
import { Hangul, match } from '../../src/text/hangul';
import { CODES } from '../../src/text/hangul-tables';
import { BLACK, WHITE, blankScreen, letter, tile } from './glyph-helpers';

describe('Hangul', () => {
  test('match finds id from pattern', () => {
    const [key, id] = [...CODES][0];
    const rgb = blankScreen();
    tile(rgb, 16, 8, key, WHITE, BLACK);
    expect(Hangul.codeAt(rgb, 16, 8)).toBe(id);
    expect(match(rgb, 8 * 256 + 16)).toEqual({ id, ink: WHITE, paper: BLACK });
  });

  test('match accepts inverted pattern with swapped colors', () => {
    const [key, id] = [...CODES][3];
    const rgb = blankScreen();
    tile(rgb, 0, 0, ~key & 0xffff_ffff_ffff_ffffn, WHITE, BLACK);
    expect(match(rgb, 0)).toEqual({ id, ink: BLACK, paper: WHITE });
  });

  test('blank tile is id 1, three colors is id 0', () => {
    const rgb = blankScreen();
    expect(match(rgb, 0).id).toBe(1);
    rgb[1] = WHITE;
    rgb[2] = 0xff123456 | 0;
    expect(match(rgb, 0).id).toBe(0);
  });

  test('read joins letters and spaces', () => {
    const rgb = blankScreen();
    letter(rgb, 0, 15, '오');
    letter(rgb, 1, 15, '뉴');
    letter(rgb, 3, 15, '가');
    letter(rgb, 0, 16, 'Z');
    expect(new Hangul().read(rgb)).toBe('오뉴 가\nZ');
  });

  test('known matches CODES values in 4..141', () => {
    expect(Hangul.known(3)).toBe(false);
    expect(Hangul.known([...CODES.values()][0])).toBe(true);
    expect(Hangul.known(200)).toBe(false);
  });
});
