import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import BottomNav from '@/components/BottomNav';

export default async function CoderLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.email) redirect('/');

  return (
    <div className="shell">
      {children}
      <BottomNav />
    </div>
  );
}
