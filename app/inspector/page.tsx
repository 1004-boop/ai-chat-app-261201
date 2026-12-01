import type { Metadata } from "next";
import { InspectorScreen } from "@/components/inspector/inspector-screen";

export const metadata: Metadata = {
  title: "MCP Inspector",
  description: "MCP 서버의 Tools, Resources, Prompts를 살펴보는 화면",
};

export default function InspectorPage() {
  return <InspectorScreen />;
}
