import { ChatScreen } from "@/components/chat/chat-screen";

export default function Home() {
  const model = process.env.GEMINI_MODEL?.trim() || "Gemini";
  return <ChatScreen model={model} />;
}
