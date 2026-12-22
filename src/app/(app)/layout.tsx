import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import Sidebar from "@/components/Sidebar";
import TopBar from "@/components/TopBar";
import { SidebarProvider } from "@/components/SidebarContext";
import HorasDedicadasDialog from "@/components/HorasDedicadasDialog";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if ((session.user as any).role === "CLIENTE") redirect("/portal-cliente");

  return (
    <SidebarProvider>
      <div className="flex h-screen supports-[height:100dvh]:h-[100dvh]">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TopBar />
          <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      </div>
      <HorasDedicadasDialog />
    </SidebarProvider>
  );
}
