import { describe, expect, it } from 'vitest';
import { CHAT, chatMessageProblem, faqProblem, FAQ_LIMITS, SUPPORT_QUICK } from '../../src/chat.js';

describe('the support chat (L12 #15)', () => {
  it('a message needs words or a photo', () => {
    expect(chatMessageProblem({ text: '  ' })).toBe('empty');
    expect(chatMessageProblem({ text: '', photos: [] })).toBe('empty');
    expect(chatMessageProblem({ text: '', photos: ['/uploads/a.jpg'] })).toBeNull();
    expect(chatMessageProblem({ text: 'فين طلبي؟' })).toBeNull();
  });

  it('caps the words and the photos', () => {
    expect(chatMessageProblem({ text: 'ا'.repeat(CHAT.textMax) })).toBeNull();
    expect(chatMessageProblem({ text: 'ا'.repeat(CHAT.textMax + 1) })).toBe('long');
    expect(chatMessageProblem({ text: 'x', photos: Array(CHAT.photosMax + 1).fill('/uploads/a.jpg') })).toBe('photos');
  });

  it("offers the demo's ready messages", () => {
    expect(SUPPORT_QUICK.ar).toEqual(['فين طلبي؟', 'عايز أغير العنوان', 'في مشكلة في الدفع', 'عايز أكلم حد']);
    expect(SUPPORT_QUICK.en).toHaveLength(4);
  });
});

describe('أسئلة بتتكرر (L12 #15)', () => {
  it('a question and its answer are both needed, within their limits', () => {
    expect(faqProblem({ question: 'هل في رسوم خدمة؟', answer: 'لأ.' })).toBeNull();
    expect(faqProblem({ question: ' ', answer: 'لأ.' })).toBe('question');
    expect(faqProblem({ question: 'سؤال؟', answer: '' })).toBe('answer');
    expect(faqProblem({ question: 'س'.repeat(FAQ_LIMITS.question + 1), answer: 'لأ.' })).toBe('question');
    expect(faqProblem({ question: 'سؤال؟', answer: 'ج'.repeat(FAQ_LIMITS.answer + 1) })).toBe('answer');
  });
});
