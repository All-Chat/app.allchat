import AdminPanel from "@/components/admin/AdminPanel";

/** Reseller admin panel: only the signed-in reseller's customers and their sub-users. */
export default function ResellerAdminPage() {
  return <AdminPanel mode="reseller" />;
}
