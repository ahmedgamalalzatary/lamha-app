import { describe, expect, it } from 'vitest';
import { imagesAfter, parseCalories, PRODUCT_IMAGES_MAX } from '../../src/catalog.js';

const A = '/uploads/catalog/a.jpg';
const B = '/uploads/catalog/b.jpg';
const C = '/uploads/catalog/c.jpg';

describe('imagesAfter (D18): a product\'s photos after a save', () => {
  it('takes the sent list in its order, each once, up to the max', () => {
    expect(imagesAfter([A], { images: [C, B, C] })).toEqual([C, B]);
    expect(imagesAfter([A], { images: [] })).toEqual([]);
    const many = Array.from({ length: 8 }, (_, i) => `/uploads/catalog/${i}.jpg`);
    expect(imagesAfter([], { images: many })).toHaveLength(PRODUCT_IMAGES_MAX);
  });

  it('sent with only image (an old form or app build), changes the main one and keeps the rest', () => {
    expect(imagesAfter([A, B], { image: C })).toEqual([C, B]);
    expect(imagesAfter([A, B], { image: B })).toEqual([B]);
    expect(imagesAfter([], { image: A })).toEqual([A]);
  });

  it('null takes the main one away, the next becoming main', () => {
    expect(imagesAfter([A, B, C], { image: null })).toEqual([B, C]);
  });

  it('leaves them as they are when neither is sent, and the list wins over image', () => {
    expect(imagesAfter([A], {})).toBeUndefined();
    expect(imagesAfter([A], { image: C, images: [B] })).toEqual([B]);
  });
});

describe('parseCalories (D18)', () => {
  it('reads a whole number up to the max, Arabic digits too; empty is none', () => {
    expect(parseCalories(' 450 ')).toBe(450);
    expect(parseCalories('٤٥٠')).toBe(450);
    expect(parseCalories('0')).toBe(0);
    expect(parseCalories('')).toBeNull();
    expect(parseCalories('2.5')).toBeUndefined();
    expect(parseCalories('-1')).toBeUndefined();
    expect(parseCalories('10001')).toBeUndefined();
  });
});
