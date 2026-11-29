import { Gate } from '@/core/navigation/area-gate';
import { RoleTabs } from '@/core/navigation/RoleTabs';
import { AdminLive } from '@/features/chat/hooks/useAdminLive';
import { useInbox } from '@/features/chat/api/chat';

/** The admin's tabs: الحسابات, الدعم (with the threads waiting on an answer, L12 #15) and حسابي. */
export default function Layout() {
  return (
    <Gate area="admin">
      <AdminTabs />
      <AdminLive />
    </Gate>
  );
}

function AdminTabs() {
  const inbox = useInbox('open');
  // Every loaded page, as the inbox shows them; a chat that moved up while paging is counted once.
  const waiting = new Set(inbox.data?.pages.flat().filter((c) => c.unread > 0).map((c) => c.id)).size;
  return <RoleTabs role="admin" badges={{ support: waiting }} />;
}
