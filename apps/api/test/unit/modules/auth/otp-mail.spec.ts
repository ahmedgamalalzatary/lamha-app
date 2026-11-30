import { otpMail } from '../../../../src/modules/auth/otp-mail.js';

describe('otpMail (inbox, not spam)', () => {
  const mail = otpMail('a@example.com', '482913');

  it('names the app in the subject and keeps the code out of it', () => {
    expect(mail.subject).toBe('وصّل: رمز التحقق الخاص بك');
    expect(mail.subject).not.toContain('482913');
  });

  it('carries the code and says why the email came, in both the text and the HTML', () => {
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain('482913');
      expect(body).toContain('وصلك هذا البريد لأنك طلبت رمز تحقق في تطبيق وصّل. لو مش أنت، تجاهل الرسالة.');
    }
  });
});
