import { describe, expect, it } from 'vitest';
import { BOT, BOT_DAILY_LIMIT_RANGE, botSettingsProblem, botTurnsProblem, latestBotTurns, namesBotSupport } from '../../src/bot.js';
import { ADMIN_NAV_KEYS, PERMISSION_DEPENDENCIES, PERMISSION_KEYS } from '../../src/permissions.js';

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

describe('مساعد وصّل in the dashboard (E2)', () => {
  it('lets the admin set the daily questions from 1 to 500', () => {
    expect(BOT_DAILY_LIMIT_RANGE).toEqual({ min: 1, max: 500 });
    expect(botSettingsProblem({ dailyLimit: 1 })).toBeNull();
    expect(botSettingsProblem({ dailyLimit: 500, enabled: false })).toBeNull();
    expect(botSettingsProblem({})).toBeNull();
    expect(botSettingsProblem({ dailyLimit: 0 })).toBe('dailyLimit');
    expect(botSettingsProblem({ dailyLimit: 501 })).toBe('dailyLimit');
    expect(botSettingsProblem({ dailyLimit: 2.5 })).toBe('dailyLimit');
  });

  it('has a key to see it and one to change it, which needs the first', () => {
    expect(PERMISSION_KEYS).toContain('bot.read');
    expect(PERMISSION_KEYS).toContain('bot.settings');
    expect(PERMISSION_DEPENDENCIES['bot.settings']).toEqual(['bot.read']);
    expect(ADMIN_NAV_KEYS['/settings/bot']).toEqual(['bot.read']);
  });
});

describe('the turns the AI sees', () => {
  const turn = (role: 'user' | 'assistant', i: number) => ({ role, text: `${role} ${i}` });

  it('keeps the latest BOT.turnsSent, always starting with a question', () => {
    // Five exchanges and a new question: the latest 10 would start with a reply.
    const chat = [...Array.from({ length: 5 }, (_, i) => [turn('user', i), turn('assistant', i)]).flat(), turn('user', 5)];
    const sent = latestBotTurns(chat);
    expect(sent[0]).toEqual(turn('user', 1));
    expect(sent).toHaveLength(BOT.turnsSent - 1);
    expect(sent.at(-1)).toEqual(turn('user', 5));
  });

  it('leaves a short chat as it is', () => {
    expect(latestBotTurns([turn('user', 0)])).toEqual([turn('user', 0)]);
  });
});
