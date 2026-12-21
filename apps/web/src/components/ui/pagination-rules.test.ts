import { describe, expect, it } from 'vitest';
import { pageWindow } from './pagination-rules';

describe('pageWindow', () => {
  it('shows every page when there are few', () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('collapses the far end behind a gap', () => {
    expect(pageWindow(1, 20)).toEqual([1, 2, 3, 4, 'gap', 20]);
  });
  it('collapses both sides in the middle', () => {
    expect(pageWindow(10, 20)).toEqual([1, 'gap', 9, 10, 11, 'gap', 20]);
  });
  it('collapses the near end close to the last page', () => {
    expect(pageWindow(20, 20)).toEqual([1, 'gap', 17, 18, 19, 20]);
  });
  it('fills a single skipped page instead of showing a gap', () => {
    expect(pageWindow(4, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20]);
    expect(pageWindow(5, 20)).toEqual([1, 'gap', 4, 5, 6, 'gap', 20]);
  });
  it('clamps an out-of-range page', () => {
    expect(pageWindow(99, 20)).toEqual([1, 'gap', 17, 18, 19, 20]);
  });
});
