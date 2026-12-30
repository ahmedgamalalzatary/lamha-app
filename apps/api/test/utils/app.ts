import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { Mailer, type MailMessage } from '../../src/core/mail/mailer.js';
import { ExpoPush, type PushMessage, type PushTicket } from '@tawsela/notify';
import { type SocialIdentity, SocialVerifier } from '../../src/modules/auth/social-verifier.js';
import { ImageFetcher, ImageFetchError } from '../../src/modules/catalog/store-file/image-fetcher.js';
import sharp from 'sharp';
import type { SocialProvider } from '@tawsela/shared';
import type { AiChatMessage, AiCompletion, AiToolDefinition } from '../../src/modules/bot/ai-provider.js';
import { BotModel } from '../../src/modules/bot/bot-model.js';

/** Every email the app sent during the tests, newest last. Nothing leaves the machine. */
export const mailbox: MailMessage[] = [];

class FakeMailer {
  async send(message: MailMessage) {
    mailbox.push(message);
  }
}

/** Every push the app sent during the tests, newest last. Nothing reaches Expo. */
export const pushOutbox: PushMessage[] = [];

/** A token starting "ExponentPushToken[gone" answers DeviceNotRegistered, as Expo does for a removed app. */
class FakeExpoPush {
  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    pushOutbox.push(...messages);
    return messages.map((m) => (m.to.startsWith('ExponentPushToken[gone') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' }));
  }
}

/** What a fake Google or Apple token says (L8 #17). */
interface FakeClaims {
  provider: SocialProvider;
  sub: string;
  email: string | null;
  verified: boolean;
  /** Apple puts no name in its token. */
  name: [string, string] | null;
}

/** A token the fake provider check accepts: no network, no keys. */
export const fakeSocialToken = (claims: FakeClaims) => `fake.${Buffer.from(JSON.stringify(claims)).toString('base64url')}`;

/** Both providers on; a token is good when fakeSocialToken made it for that provider. */
class FakeSocialVerifier {
  enabled() {
    return { google: true, apple: true };
  }

  async verify(provider: SocialProvider, token: string): Promise<SocialIdentity | null> {
    if (!token.startsWith('fake.')) return null;
    const claims = JSON.parse(Buffer.from(token.slice(5), 'base64url').toString()) as FakeClaims;
    if (claims.provider !== provider) return null;
    return { sub: claims.sub, email: claims.email, emailVerified: claims.verified, firstName: claims.name?.[0] ?? '', lastName: claims.name?.[1] ?? '' };
  }
}

/** What the fake image fetcher was asked for, in order; `gate` holds every download until it resolves. */
export const imageLinks = {
  asked: [] as string[],
  gate: null as Promise<void> | null,
  reset() {
    this.asked = [];
    this.gate = null;
  },
};

/**
 * Item 16's image links, without the network: any https://img.test/ link is a small PNG, except one
 * with "broken" in it; one with "flaky" does not answer the first time.
 */
class FakeImageFetcher {
  async fetch(link: string): Promise<Buffer> {
    imageLinks.asked.push(link);
    await imageLinks.gate;
    if (link.includes('flaky') && imageLinks.asked.filter((l) => l === link).length === 1) throw new ImageFetchError('الموقع مردّش', true);
    if (!link.startsWith('https://img.test/') || link.includes('broken')) throw new ImageFetchError('الموقع رجّع 404');
    return sharp({ create: { width: 8, height: 8, channels: 3, background: '#f60' } }).png().toBuffer();
  }
}

/**
 * مساعد وصّل's AI (item 1), without the network: it answers from `script` in order and records what
 * it was sent. `on: false` is an API with no AI settings; `failWith` makes every call fail.
 */
export const botModel = {
  on: true,
  script: [] as AiCompletion[],
  requests: [] as { messages: AiChatMessage[]; tools: string[]; json: boolean }[],
  failWith: null as Error | null,
  reset() {
    this.on = true;
    this.script = [];
    this.requests = [];
    this.failWith = null;
  },
};

class FakeBotModel {
  enabled() {
    return botModel.on;
  }

  async complete(messages: AiChatMessage[], tools: AiToolDefinition[], options: { json?: boolean }): Promise<AiCompletion> {
    botModel.requests.push({ messages: structuredClone(messages), tools: tools.map((t) => t.function.name), json: options.json === true });
    if (botModel.failWith) throw botModel.failWith;
    const next = botModel.script.shift();
    if (!next) throw new Error('The bot test script ran out');
    return next;
  }
}

/** The 4-digit code in the newest email to this address. */
export function lastCodeTo(email: string): string {
  const mail = mailbox.filter((m) => m.to === email).at(-1);
  const code = mail?.text.match(/\b\d{4}\b/)?.[0];
  if (!code) throw new Error(`No code was emailed to ${email}`);
  return code;
}

/** The real app, configured exactly like main.ts, against the tawsela_test database. */
export async function createTestApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Mailer)
    .useClass(FakeMailer)
    .overrideProvider(ExpoPush)
    .useClass(FakeExpoPush)
    .overrideProvider(SocialVerifier)
    .useClass(FakeSocialVerifier)
    .overrideProvider(ImageFetcher)
    .useClass(FakeImageFetcher)
    .overrideProvider(BotModel)
    .useClass(FakeBotModel)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}
