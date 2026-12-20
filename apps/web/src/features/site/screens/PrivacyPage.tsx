import Link from 'next/link';
import { SITE_UPDATED } from '../site';
import { H1, H1En, Half, H3, List, Mail, SiteShell } from '../components/SiteShell';

const deleteLink = (label: string) => (
  <Link href="/delete-account" className="text-tw-700 underline">
    {label}
  </Link>
);

/**
 * wassal.team/privacy: the privacy policy both stores link to (store review S2). It says what the app
 * really collects (docs/store-readiness.md §4.1) and what deleting an account removes
 * (UsersRepository.deleteAccount); change them together.
 */
export function PrivacyPage() {
  return (
    <SiteShell>
      <Half lang="ar">
        <H1>سياسة الخصوصية</H1>
        <p className="text-sm text-tw-ink-2">آخر تحديث: {SITE_UPDATED.ar}</p>
        <p>
          وصّل (Wassal) تطبيق لتوصيل الطلبات في مصر: مطاعم ومحلات وصيدليات، و&quot;ابعت أي حاجة&quot;. السياسة دي بتشرح البيانات اللي بنجمعها، وبنستخدمها في إيه، ومين
          بيشوفها، وإزاي تحذفها. للتواصل: <Mail />.
        </p>
        <H3>البيانات اللي بنجمعها</H3>
        <List
          items={[
            'الحساب: الاسم ورقم الموبايل والبريد الإلكتروني وكلمة المرور (محفوظة مشفّرة، محدش يقدر يقراها)، وصورة الحساب والنوع لو حددتهم. ولو دخلت بحساب Google أو Apple: الاسم والبريد اللي بيوصلونا منه.',
            'العناوين: عناوين التوصيل ومكانها على الخريطة.',
            'موقع العميل: والتطبيق مفتوح بس، علشان تحدد نقطة التوصيل على الخريطة لو حبيت.',
            'موقع المندوب وهو بيشوف العروض: التطبيق بيبعت مكانه مع طلب العروض علشان نحسب بُعد كل محل عنه ونرتب الأقرب الأول؛ بنستخدمه للرد ده بس ولا نحفظه.',
            'موقع المندوب وقت التوصيل: من ساعة ما يدوس "خارج للتوصيل" لحد ما الطلب يتسلّم أو يتلغي، التطبيق بيبعت مكانه أول بأول، حتى لو في الخلفية أو الشاشة مقفولة، علشان عميل الطلب يتابعه على الخريطة. طول ما ده شغال بيظهر إشعار ثابت على أندرويد أو علامة الموقع الزرقا على آيفون، وبيقف لوحده بعد آخر طلب معاه. بنحفظ آخر مكان معروف بس (مكان واحد بيتكتب فوق اللي قبله، من غير سجل لتحركاته)، وفريق وصّل بيستخدمه علشان يتابع التوصيل ويختار أقرب مندوب.',
            'الطلبات: المنتجات والمبالغ وطريقة الدفع والعنوان والرقم والملاحظات والبقشيش، والتقييمات والشكاوى والاقتراحات.',
            'الصور اللي إنت تختارها: صورة الحساب، روشتة أو صورة منتج للصيدلية، صورة لمشكلة في طلب، وصور محادثة الدعم والمحادثة مع المندوب أو العميل.',
            'بيانات صحية: الروشتة اللي بتبعتها بتروح للصيدلية اللي اخترتها بس، علشان تسعّر الطلب وتجهزه. وصّل مش بيبيع أدوية ولا بيصرفها: الصيدليات المرخّصة هي اللي بتستلم الروشتة وتسعّرها وتجهّز الطلب على مسؤوليتها، ووصّل بيوصّل بس، ومش بيقدّم استشارة طبية.',
            'رسائل محادثة الدعم، والمحادثة بين العميل والمندوب عن الطلب، والتقييمات اللي بتكتبها على المحلات، والبلاغات اللي بتبعتها عن تقييمات.',
            'مساعد وصّل (الذكاء الاصطناعي): لما تسأله، رسايلك في المحادثة بتتبعت لشركة الذكاء الاصطناعي اللي بتجهّز الرد، ومعاها اللي يلزم سؤالك بس: محلات ومنتجات وعروض، ومحلاتك المفضلة، وطلباتك (المحل والمنتجات والمبلغ والحالة والميعاد واسم المندوب). مش بنبعتلها اسمك ولا رقمك ولا عنوانك، إلا لو كتبتهم إنت في الرسالة، فبلاش تكتب بيانات حساسة. سيرفر وصّل مش بيحفظ المحادثة دي، بيحفظ عدد أسئلتك في اليوم بس.',
            'مستندات المندوب: صور البطاقة والرخصة، وفريق وصّل بس اللي بيشوفها.',
            'المحفظة والنقاط: الرصيد وكل حركة إضافة أو خصم، والنقاط اللي كسبتها أو استخدمتها، ومكافآت الدعوة والكوبونات.',
            'كلمات البحث: بنحفظها 30 يوم من غير ما نربطها بحسابك، علشان نعرض "الأكثر بحثًا".',
            'بيانات الجهاز والاستخدام: رمز الإشعارات، رقم إصدار التطبيق ونوع الموبايل، والأيام اللي فتحت فيها التطبيق.',
            'تقارير الأعطال: لما التطبيق يقع بيبعت تفاصيل فنية عن الخطأ (الشاشة ونص الخطأ ونوع الموبايل)، ولو إنت مسجّل دخول بتتربط بحسابك علشان نقدر نصلّحها.',
          ]}
        />
        <H3>بنستخدمها في إيه</H3>
        <List
          items={[
            'توصيل طلبك، وتسجيل دخولك وحماية حسابك (أكواد التحقق بتوصل على بريدك).',
            'إشعارات بحالة طلبك، والعروض لو سايبها شغالة (تقدر تقفلها من حسابي ← إعدادات الإشعارات).',
            'الرد عليك في الدعم وحل المشاكل.',
            'متابعة الطلب على الخريطة وهو في الطريق، وردود مساعد وصّل على أسئلتك.',
            'المحفظة والنقاط والكوبونات ومكافآت الدعوة.',
            'تحسين التطبيق ومنع إساءة الاستخدام، وتقارير مجمّعة للإدارة.',
          ]}
        />
        <H3>مين بيشوف بياناتك</H3>
        <List
          items={[
            'المحل أو الصيدلية اللي طلبت منها، والمندوب اللي بيوصل طلبك: اللي يلزم الطلب بس (الاسم والرقم والعنوان والطلب).',
            'عميل الطلب بيشوف اسم المندوب ورقمه، ومكانه على الخريطة والطلب في الطريق بس. والمحادثة بينهم بيشوفها الاتنين، وفريق وصّل يقدر يراجعها.',
            'التقييم اللي بتكتبه على محل بيظهر للكل باسمك الأول.',
            'مقدمي خدمات بيشتغلوا لحسابنا: السيرفر اللي عليه التطبيق، خدمة إشعارات Expo مع Firebase Cloud Messaging من Google وApple Push Notification service، بريد Google (Gmail) لإرسال الأكواد، والخريطة: خرائط Google على أندرويد وخرائط Apple على آيفون، وXiaomi MiMo للذكاء الاصطناعي في مساعد وصّل.',
            'الجهات الرسمية لو القانون طلب.',
          ]}
        />
        <p>مش بنبيع بياناتك، ومفيش إعلانات ولا تتبع ليك في تطبيقات أو مواقع تانية.</p>
        <H3>الحماية</H3>
        <p>كل الاتصال بين التطبيق والسيرفر مشفّر (HTTPS)، وكلمات المرور محفوظة مشفّرة.</p>
        <H3>اختياراتك</H3>
        <List
          items={[
            'تعدل بياناتك من حسابي ← إعدادات حسابي.',
            'تقفل الإشعارات أو إذن الموقع أو الكاميرا أو الصور من إعدادات التطبيق أو الموبايل. المندوب محتاج الموقع شغال علشان يشوف العروض.',
            <span key="delete">تحذف حسابك من حسابي ← حذف الحساب، أو من صفحة {deleteLink('حذف الحساب')}.</span>,
          ]}
        />
        <H3>مدة الاحتفاظ والحذف</H3>
        <p>
          بنحتفظ ببيانات حسابك طول ما هو موجود. لما تحذفه، بتتمسح فورًا: اسمك ورقمك وبريدك وكلمة المرور وصورتك وعناوينك المحفوظة ومفضلتك وسلاتك وإشعاراتك ورمز
          الإشعارات وكلام تقييماتك (النجوم بتفضل في تقييم المحل من غير اسمك). اللي بيفضل من غير اسمك، وبيتمسح لوحده في مواعيده:
        </p>
        <List
          items={[
            'سجلات الطلبات (المنتجات والمبالغ والعنوان والرقم اللي اتكتبوا على الطلب): 5 سنين للضرايب والحسابات، وبعدها العنوان والرقم والملاحظات بيتمسحوا.',
            'صور الروشتات وصور المشاكل في الطلبات: 90 يوم بعد الطلب أو الشكوى.',
            'محادثات الدعم والشكاوى والاقتراحات: سنتين.',
            'تقارير الأعطال: 90 يوم. كلمات البحث: 30 يوم.',
            'الصور اللي اترفعت ومتبعتتش في طلب أو شكوى أو محادثة: يوم واحد.',
            'سجل رموز التحقق (رقمك وبريدك وإمتى اتبعت الرمز واتستخدم): 30 يوم، علشان نقدر نساعدك لو الرمز موصلكش. الرمز نفسه بيتمسح أول ما مدته تخلص.',
          ]}
        />
        <p>الصور الخاصة (الروشتات وصور الشكاوى والمحادثات) مش بتتفتح من لينك عام؛ بتوصل بس للي من حقه يشوفها: إنت، والصيدلية اللي طلبت منها، والطرف التاني في محادثة الطلب، وفريق وصّل.</p>
        <p>
          المحادثة بين العميل والمندوب بصورها بتفضل مع سجل الطلب، ومالهاش ميعاد مسح تلقائي حاليًا. مستندات المندوب بتتمسح مع حسابه، وآخر مكان معروف ليه بيفضل من غير
          اسمه.
        </p>
        <H3>الأطفال</H3>
        <p>وصّل للكبار من 18 سنة، ومش بنجمع بيانات أطفال عن قصد.</p>
        <H3>التغييرات</H3>
        <p>لو غيرنا السياسة دي هننشر النسخة الجديدة هنا بتاريخها، ولو التغيير مهم هنبلغك في التطبيق.</p>
        <H3>تواصل معانا</H3>
        <p>
          أي سؤال عن بياناتك: <Mail />.
        </p>
      </Half>
      <Half lang="en">
        <H1En>Privacy policy</H1En>
        <p className="text-sm text-tw-ink-2">Last updated: {SITE_UPDATED.en}</p>
        <p>
          Wassal (وصّل) is a delivery app in Egypt for restaurants, shops and pharmacies, and &quot;Send anything&quot;. This policy explains what data we collect, what we
          use it for, who sees it and how to delete it. Contact: <Mail />.
        </p>
        <H3>What we collect</H3>
        <List
          items={[
            'Account: name, mobile number, email and password (stored hashed; nobody can read it), and a profile photo and gender if you add them. If you sign in with Google or Apple: the name and email it gives us.',
            'Addresses: your delivery addresses and their point on the map.',
            'Customers’ location: only while the app is open, to pin the delivery point on the map if you want to.',
            'Drivers’ location when looking at offers: the app sends the driver’s position with each request for order offers, so we can show how far each store is and list the nearest first; it is used for that answer only and never stored.',
            'Drivers’ location during a delivery: from the moment the driver taps “Out for delivery” until the order is handed over or cancelled, the app keeps sending the driver’s position, even in the background or with the screen locked, so that order’s customer can follow it on the map. While this runs, Android shows a fixed notification and iPhone shows the blue location indicator; it stops on its own after the last order being carried. We store only the last known position (one value, overwritten each time, with no history of movements), which Wassal’s team uses to follow deliveries and choose the nearest driver.',
            'Orders: items, amounts, payment method, address, phone, notes and tips, plus ratings, complaints and suggestions.',
            'Photos you choose: a profile photo, a prescription or product photo for a pharmacy, a photo of a problem with an order, and photos in the support chat or the chat between customer and driver.',
            'Health information: a prescription you send goes only to the pharmacy you chose, so it can price and prepare the order. Wassal does not sell or dispense medicine: licensed pharmacies on the platform receive the prescription photo, price it and prepare the order under their own responsibility; Wassal only delivers, and gives no medical advice.',
            'Support chat messages, the chat between the customer and the driver about an order, the reviews you write on stores, and the reports you send about reviews.',
            'Wassal assistant (AI): when you ask it something, your messages in that chat are sent to the AI company that prepares the answer, with only what your question needs: stores, products and offers, your favourite stores, and your orders (store, items, amount, status, time and the driver’s name). We do not send it your name, number or address unless you type them yourself, so please do not write sensitive details. Wassal’s server does not keep this chat, only how many questions you asked each day.',
            'Drivers’ documents: photos of the ID card and licence, seen only by Wassal’s team.',
            'Wallet and points: the balance and every addition or deduction, the points you earn or use, and invite rewards and coupons.',
            'Search words: kept for 30 days without being linked to your account, to show the most searched words.',
            'Device and usage: the push notification token, the app build and phone platform, and the days you open the app.',
            'Crash reports: when the app crashes it sends technical details of the error (the screen, the error text and the phone model), linked to your account if you are signed in, so we can fix it.',
          ]}
        />
        <H3>How we use it</H3>
        <List
          items={[
            'To deliver your orders, sign you in and keep your account safe (verification codes go to your email).',
            'To notify you about your orders, and about offers if you leave them on (Account → Notification settings turns them off).',
            'To answer you in support and solve problems.',
            'To show the order on the map while it is on the way, and to answer your questions to the Wassal assistant.',
            'For the wallet, points, coupons and invite rewards.',
            'To improve the app, prevent misuse, and give the team aggregate reports.',
          ]}
        />
        <H3>Who sees your data</H3>
        <List
          items={[
            'The store or pharmacy you order from and the driver delivering it: only what the order needs (name, phone, address and the order).',
            'The order’s customer sees the driver’s name and number, and the driver’s position on the map only while the order is on the way. Their chat is seen by both of them, and Wassal’s team can review it.',
            'A review you write on a store is shown to everyone with your first name.',
            'Service providers working for us: our server host, Expo’s push service with Google Firebase Cloud Messaging and Apple Push Notification service, Google’s Gmail to send codes, and the map: Google Maps on Android and Apple Maps on iPhone, and Xiaomi MiMo for the AI in the Wassal assistant.',
            'Authorities, when the law requires.',
          ]}
        />
        <p>We do not sell your data, show ads, or track you across other apps or websites.</p>
        <H3>Security</H3>
        <p>All traffic between the app and our server is encrypted (HTTPS), and passwords are stored hashed.</p>
        <H3>Your choices</H3>
        <List
          items={[
            'Edit your details in Account → Account settings.',
            'Turn off notifications, location, camera or photo access in the app or the phone’s settings. Drivers need location on to see order offers.',
            <span key="delete">Delete your account in Account → Delete account, or on the {deleteLink('Delete account')} page.</span>,
          ]}
        />
        <H3>Retention and deletion</H3>
        <p>
          We keep your account data while the account exists. When you delete it, these are erased at once: your name, number, email, password, photo, saved addresses,
          favourites, carts, notifications, push token and the words of your reviews (their stars stay in the store&apos;s rating, without your name). What stays,
          without your name, is deleted on its own schedule:
        </p>
        <List
          items={[
            'Order records (items, amounts, and the address and phone written on the order): 5 years, for tax and accounting; then the address, phone and notes are erased.',
            'Prescription photos and photos of problems with orders: 90 days after the order or the complaint.',
            'Support chats, complaints and suggestions: 2 years.',
            'Crash reports: 90 days. Search words: 30 days.',
            'Photos uploaded but never sent with an order, a complaint or a chat: 1 day.',
            'Verification code records (your phone and email, and when a code was sent and used): 30 days, so we can help if a code did not arrive. The code itself is erased as soon as it expires.',
          ]}
        />
        <p>
          Private photos (prescriptions, complaint and chat photos) never open from a public link; they reach only those allowed to see them: you, the pharmacy you
          ordered from, the other person in an order&apos;s chat, and Wassal&apos;s team.
        </p>
        <p>
          The chat between customer and driver, with its photos, stays with the order&apos;s record and has no automatic deletion date at present. A driver&apos;s documents are
          erased with the account; the last known position stays without the driver&apos;s name.
        </p>
        <H3>Children</H3>
        <p>Wassal is for adults aged 18 and over, and we do not knowingly collect children’s data.</p>
        <H3>Changes</H3>
        <p>If we change this policy we will post the new version here with its date, and tell you in the app if the change is important.</p>
        <H3>Contact</H3>
        <p>
          Any question about your data: <Mail />.
        </p>
      </Half>
    </SiteShell>
  );
}
