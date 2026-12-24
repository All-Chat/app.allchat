import PanelGate from "@/components/PanelGate";

/** Asks for the panel password first, when the AllChat admin set one for this account. */
export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return <PanelGate>{children}</PanelGate>;
}
