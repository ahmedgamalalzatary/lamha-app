import { H1, H1En, Half, H3, List, Mail, SiteShell } from '../components/SiteShell';

/**
 * wassal.team/delete-account: Google Play's web link for deleting an account without the app. What
 * goes and what stays follows UsersRepository.deleteAccount (store review S2).
 */
export function DeleteAccountPage() {
  return (
    <SiteShell>
      <Half lang="ar">
        <H1>حذف الحساب</H1>
        <p>تقدر تحذف حسابك في وصّل في أي وقت.</p>
        <H3>من التطبيق (الأسرع)</H3>
        <p>افتح وصّل ← حسابي ← حذف الحساب، اكتب كلمة المرور واضغط &quot;تأكيد الحذف&quot;. الحساب بيتحذف في نفس اللحظة.</p>
        <H3>من غير التطبيق</H3>
        <p>
          ابعتلنا على <Mail subject="طلب حذف حساب وصّل" /> من البريد المسجل في حسابك، أو اكتب رقم الموبايل المسجل. بنتأكد إن الحساب بتاعك، ونحذفه خلال 7 أيام ونرد
          عليك.
        </p>
        <p>المندوبين وشركاء المحلات: حساباتكم بتعملها إدارة وصّل، فابعتوا نفس الطلب على البريد ده.</p>
        <H3>اللي بيتحذف</H3>
        <List
          items={[
            'الاسم ورقم الموبايل والبريد الإلكتروني وكلمة المرور وصورة الحساب.',
            'العناوين والمفضلة والسلات والإشعارات، وتسجيل الموبايل لاستقبال الإشعارات.',
            'كلام تقييماتك على المحلات (النجوم بتفضل في تقييم المحل من غير اسمك).',
            'كل الأجهزة اللي فاتحة الحساب بتخرج منه.',
            'رصيد المحفظة والنقاط بيضيع ومش بيرجع.',
          ]}
        />
        <H3>اللي بيفضل، ومن غير اسمك</H3>
        <p>
          سجلات الطلبات اللي اتعملت (المنتجات والمبالغ والعنوان والرقم اللي اتكتبوا على كل طلب) 5 سنين للضرايب والحسابات؛ صور الروشتات والشكاوى 90 يوم؛ ومحادثات
          الدعم والشكاوى سنتين. بعد كده بتتمسح لوحدها، وطول المدة دي مش مربوطة باسمك. رقمك وبريدك بيبقوا متاحين تعمل بيهم حساب جديد.
        </p>
        <p>المحادثة بين العميل والمندوب بتفضل مع سجل الطلب، ومالهاش ميعاد مسح تلقائي حاليًا. وللمندوب: مستنداته بتتمسح مع حسابه، وآخر مكان معروف ليه بيفضل من غير اسمه.</p>
      </Half>
      <Half lang="en">
        <H1En>Delete your account</H1En>
        <p>You can delete your Wassal account at any time.</p>
        <H3>In the app (fastest)</H3>
        <p>Open Wassal → Account → Delete account, enter your password and tap &quot;Confirm deletion&quot;. The account is deleted at once.</p>
        <H3>Without the app</H3>
        <p>
          Email <Mail subject="Wassal account deletion request" /> from the email on your account, or include the mobile number you signed up with. We check the account
          is yours, delete it within 7 days and reply to you.
        </p>
        <p>Drivers and store partners: your accounts are made by Wassal&apos;s team, so send the same request to this email.</p>
        <H3>What is deleted</H3>
        <List
          items={[
            'Your name, mobile number, email, password and profile photo.',
            'Your addresses, favourites, carts and notifications, and your phone’s registration for push notifications.',
            'The words of your reviews of stores (their stars stay in the store’s rating, without your name).',
            'Every device signed in to the account is signed out.',
            'Any wallet balance and points are lost for good.',
          ]}
        />
        <H3>What is kept, without your name</H3>
        <p>
          The records of orders already placed (items, amounts, and the address and phone written on each order) for 5 years, for tax and accounting; prescription and
          complaint photos for 90 days; support chats and complaints for 2 years. Then they are deleted on their own, and meanwhile they are not linked to your name.
          Your number and email are free to sign up again.
        </p>
        <p>
          The chat between customer and driver stays with the order&apos;s record and has no automatic deletion date at present. For drivers: your documents are erased with the
          account, and your last known position stays without your name.
        </p>
      </Half>
    </SiteShell>
  );
}
