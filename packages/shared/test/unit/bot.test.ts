import { describe, expect, it } from 'vitest';
import { BOT, botTurnsProblem, namesBotSupport } from '../../src/bot.js';

describe('مساعد وصّل (item 1)', () => {
  it('defaults to 50 questions a customer a day and sends only the last 10 turns', () => {
    expect(BOT.dailyLimit).toBe(50);
    expect(BOT.turnsSent).toBe(10);
    expect(BOT.deadlineMs).toBeLessThan(60_000);
  });

  it("accepts a chat that ends with the customer's question", () => {
    expect(botTurnsProblem([{ role: 'user', text: 'عايز بيتزا' }])).toBeNull();
    expect(
      botTurnsProblem([
        { role: 'user', text: 'عايز بيتزا' },
        { role: 'assistant', text: 'جرب بيتزا هت.' },
        { role: 'user', text: 'وأرخص؟' },
      ]),
    ).toBeNull();
  });

  it('refuses an empty chat, one ending with the bot, and too many turns', () => {
    expect(botTurnsProblem([])).toBe('empty');
    expect(botTurnsProblem([{ role: 'user', text: 'x' }, { role: 'assistant', text: 'y' }])).toBe('last');
    expect(botTurnsProblem(Array.from({ length: BOT.turnsMax + 1 }, () => ({ role: 'user' as const, text: 'x' })))).toBe('turns');
  });

  it('refuses blank or overlong messages and unknown roles', () => {
    expect(botTurnsProblem([{ role: 'user', text: '   ' }])).toBe('text');
    expect(botTurnsProblem([{ role: 'user', text: 'ا'.repeat(BOT.questionMax + 1) }])).toBe('text');
    expect(botTurnsProblem([{ role: 'assistant', text: 'ا'.repeat(BOT.replyMax + 1) }, { role: 'user', text: 'x' }])).toBe('text');
    expect(botTurnsProblem([{ role: 'assistant', text: 'ا'.repeat(BOT.replyMax) }, { role: 'user', text: 'x' }])).toBeNull();
    expect(botTurnsProblem([{ role: 'system' as 'user', text: 'x' }])).toBe('role');
  });

  it('knows a reply that sends the customer to the support button', () => {
    expect(namesBotSupport('دوس على "كلّم الدعم" تحت')).toBe(true);
    expect(namesBotSupport('ممكن تكلم الدعم')).toBe(true);
    expect(namesBotSupport('Tap Chat with support below')).toBe(true);
    expect(namesBotSupport('جرب بيتزا هت')).toBe(false);
  });
});
