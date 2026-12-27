import TopBar from '@/components/TopBar';
import ChatView from '@/components/ChatView';

export default function ChatPage() {
  return (
    <>
      <TopBar title="Coder" />
      <main className="main">
        <ChatView />
      </main>
    </>
  );
}
