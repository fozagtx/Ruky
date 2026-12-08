import { PageHead } from "@/components/ui";
import { AdminUnpause } from "@/components/admin-unpause";

export const metadata = { title: "Switch Ruky back on · Ruky", robots: { index: false, follow: false } };

export default function AdminUnpausePage() {
  return (
    <div className="space-y-10">
      <PageHead
        eyebrow="Admin"
        title="Switch Ruky back on"
        sub="After three failed transactions in a row Ruky pauses itself. Only the admin wallet can switch it back on."
      />
      <AdminUnpause />
    </div>
  );
}
