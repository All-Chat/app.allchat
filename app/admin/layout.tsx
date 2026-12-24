import AdminGate from "@/components/admin/AdminGate";

/** Every admin page sits behind the admin panel password. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminGate>{children}</AdminGate>;
}
