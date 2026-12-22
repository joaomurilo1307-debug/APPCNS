"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import SignOutButton from "./SignOutButton";
import ConsominasLogo from "./ConsominasLogo";
import { playNotificationSound, playRingtone } from "@/lib/notificationSound";
import MiniChatWidget from "./MiniChatWidget";
import { useSidebar } from "./SidebarContext";
import { modulosEfetivos, type ModuloId } from "@/lib/acesso/catalogo";
import {
  IconHome,
  IconFolders,
  IconPiramide,
  IconCheckSquare,
  IconZap,
  IconBarChart,
  IconCalendar,
  IconChat,
  IconTarget,
  IconReport,
  IconTrendingUp,
  IconCheckCircle,
  IconShieldUser,
  IconUsers,
  IconClipboard,
} from "./NavIcons";

export type Modulo = "gestao" | "financeiro" | "aprovacoes_oc" | "diario_obra" | "comercial";

// Cada link pertence a um modulo (escolhido em /inicio); "comum" aparece nos dois.
const baseLinks: { href: string; module: Modulo | "comum"; label: string; icon: any; modulos: ModuloId[] }[] = [
  { href: "/dashboard", module: "gestao", label: "Painel", icon: IconHome, modulos: ["painel"] },
  { href: "/projetos", module: "gestao", label: "Projetos", icon: IconFolders, modulos: ["projetos"] },
  { href: "/carteira", module: "gestao", label: "Carteira", icon: IconPiramide, modulos: ["carteira"] },
  { href: "/tarefas", module: "gestao", label: "Tarefas (todas)", icon: IconCheckSquare, modulos: ["tarefas"] },
  { href: "/sprint", module: "gestao", label: "Sprint da Semana", icon: IconZap, modulos: ["sprint"] },
  { href: "/gantt", module: "gestao", label: "Gantt", icon: IconBarChart, modulos: ["gantt"] },
  { href: "/calendario", module: "gestao", label: "Calendário", icon: IconCalendar, modulos: ["calendario"] },
  { href: "/chat", module: "comum", label: "Chat", icon: IconChat, modulos: ["chat"] },
  // Equipes restaurado no menu em 14/09/2026 (pedido do Joao: admin precisa
  // conseguir cadastrar pessoas nos projetos/equipes) -- a pagina e a API
  // ja existiam prontas, so estavam fora do menu desde antes. Nucleos
  // entrou em 22/10/2026 (coordenador e gerente de nucleo).
  { href: "/equipes", module: "gestao", label: "Equipes", icon: IconUsers, modulos: ["equipes"] },
  { href: "/nucleos", module: "gestao", label: "Núcleos", icon: IconUsers, modulos: ["nucleos"] },
  { href: "/metas", module: "gestao", label: "Metas gerais", icon: IconTarget, modulos: ["metas"] },
  { href: "/relatorios", module: "gestao", label: "Relatórios", icon: IconReport, modulos: ["relatorios"] },
  { href: "/pdi", module: "gestao", label: "PDI", icon: IconTrendingUp, modulos: ["pdi"] },
  { href: "/timesheet", module: "gestao", label: "Timesheet", icon: IconCalendar, modulos: ["timesheet_auto"] },
  { href: "/aprovacoes", module: "gestao", label: "Aprovações", icon: IconCheckCircle, modulos: ["aprovacoes_projetos"] },
  { href: "/minhas-ocs", module: "comum", label: "Minhas OCs", icon: IconFolders, modulos: ["minhas_ocs"] },
  // modulo proprio "Aprovações de OC" (26/11/2026): minhas pendentes (ao vivo na Senior) e o painel geral sincronizado
  { href: "/aprovacoes/oc", module: "aprovacoes_oc", label: "Minhas aprovações de OC", icon: IconCheckCircle, modulos: ["aprovacoes_oc", "aprovacoes_oc_todas"] },
  { href: "/aprovacoes/requisicao", module: "aprovacoes_oc", label: "Minhas aprovações de requisição", icon: IconCheckCircle, modulos: ["aprovacoes_requisicao"] },
  { href: "/aprovacoes/senior", module: "aprovacoes_oc", label: "Painel geral das OCs", icon: IconBarChart, modulos: ["aprovacoes_oc", "aprovacoes_oc_todas"] },
  // Alcada de aprovacao de OC por CC e nivel (Senior F068CNA), so' leitura; mesmo acesso do painel geral das OCs (23/11/2026)
  { href: "/aprovadores-cc", module: "aprovacoes_oc", label: "Aprovadores por CC", icon: IconShieldUser, modulos: ["aprovadores_cc"] },
  // modulo proprio "Diário de Obra SVPM" (17/12/2026): RDO de topografia, um relatorio por dia no calendario
  { href: "/diario-obra-svpm", module: "diario_obra", label: "Diário de Obra SVPM", icon: IconClipboard, modulos: ["diario_obra_svpm"] },
  { href: "/programacao-pagamento", module: "financeiro", label: "Programação de Pagamento", icon: IconCheckCircle, modulos: ["programacao_pagamento"] },
  { href: "/pagamentos-realizados", module: "financeiro", label: "Pagamentos realizados", icon: IconCheckCircle, modulos: ["pagamentos_realizados"] },
  { href: "/pagamentos-itau", module: "financeiro", label: "Pagamentos Itaú (SISPAG)", icon: IconBarChart, modulos: ["pagamentos_itau"] },
  { href: "/conferencia-oc", module: "financeiro", label: "Conferência de OC", icon: IconCheckCircle, modulos: ["conferencia_oc"] },
  { href: "/despesas-recorrentes", module: "financeiro", label: "Despesas recorrentes", icon: IconBarChart, modulos: ["despesas_recorrentes"] },
  { href: "/alertas-financeiro", module: "financeiro", label: "Alertas do Financeiro", icon: IconCheckCircle, modulos: ["alertas_financeiro"] },
  { href: "/notas-fiscais", module: "financeiro", label: "Notas Fiscais recebidas", icon: IconCheckCircle, modulos: ["notas_fiscais"] },
  { href: "/contratos", module: "financeiro", label: "Contratos", icon: IconFolders, modulos: ["contratos"] },
  { href: "/custos/plano-de-contas", module: "financeiro", label: "Custo por Centro de Custo", icon: IconBarChart, modulos: ["custos"] },
  { href: "/custo-pessoal", module: "financeiro", label: "Custo de Pessoal", icon: IconUsers, modulos: ["custo_pessoal"] },
  { href: "/pjs", module: "financeiro", label: "PJs (Custo de Pessoal)", icon: IconUsers, modulos: ["pjs_cadastro"] },
  { href: "/medicao", module: "financeiro", label: "Receita e Medição", icon: IconBarChart, modulos: ["medicao"] },
  { href: "/previsao", module: "financeiro", label: "Previsão por Centro de Custo", icon: IconBarChart, modulos: ["previsao"] },
  { href: "/p0", module: "financeiro", label: "P0 dos Contratos", icon: IconFolders, modulos: ["p0"] },
  { href: "/contestacoes", module: "financeiro", label: "Contestações", icon: IconCheckCircle, modulos: ["contestacoes_custo", "custos", "contratos"] },
  { href: "/resultado-operacional", module: "financeiro", label: "Resultado Operacional", icon: IconBarChart, modulos: ["resultado_operacional"] },
  // Rito de Gestao (19/12/2026): faturamento, resultado, custo ADM e lucro contra as metas do ano; restrito (ADMIN e quem for liberado)
  { href: "/rito-de-gestao", module: "financeiro", label: "Rito de Gestão", icon: IconBarChart, modulos: ["rito_gestao"] },
  // modulo proprio "Comercial" (17/12/2026): propostas e documentos externos dos contratos; restrito (ADMIN e quem for liberado)
  { href: "/comercial", module: "comercial", label: "Comercial", icon: IconBarChart, modulos: ["comercial"] },
  { href: "/usuarios", module: "comum", label: "Usuários", icon: IconShieldUser, modulos: ["usuarios"] },
  { href: "/usuarios/senior", module: "comum", label: "Usuários do Senior", icon: IconShieldUser, modulos: ["usuarios_senior"] },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const role = (session?.user as any)?.role;
  const { open, setOpen } = useSidebar();

  // Modulo atual vem da rota; em rota sem modulo (ex: /chat, /minha-conta) mantem o ultimo escolhido.
  const [modulo, setModulo] = useState<Modulo | null>(null);
  useEffect(() => {
    if (pathname === "/inicio") return setModulo(null);
    const match = baseLinks
      .filter((l) => l.module !== "comum" && pathname?.startsWith(l.href))
      .sort((a, b) => b.href.length - a.href.length)[0];
    if (match) setModulo(match.module as Modulo);
  }, [pathname]);

  // Modulos liberados para ESTA pessoa (papel + liberacoes/bloqueios da tela Usuarios > Acesso). Enquanto a lista do servidor nao
  // chega, usa o padrao do papel (que ja esconde o financeiro restrito), para o menu nao piscar com itens que ela nao pode abrir.
  const [liberados, setLiberados] = useState<ModuloId[] | null>(null);
  // telas que o servidor esconde para esta pessoa mesmo com o modulo liberado (ex.: Contestacoes, pela configuracao do admin)
  const [ocultas, setOcultas] = useState<string[]>([]);
  useEffect(() => {
    if (!session) return;
    let vivo = true;
    fetch("/api/users/me/acesso")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (vivo && d?.modulos) setLiberados(d.modulos);
        if (vivo && Array.isArray(d?.ocultar)) setOcultas(d.ocultar);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [session]);
  const ativos = new Set<ModuloId>(liberados ?? (role ? modulosEfetivos(role, new Map()) : []));

  const links = baseLinks.filter(
    (l) => l.modulos.some((m) => ativos.has(m)) && !ocultas.includes(l.href) && (l.module === "comum" || l.module === modulo)
  );

  const [unreadTotal, setUnreadTotal] = useState(0);
  const prevTotal = useRef<number | null>(null);
  const [meetingToast, setMeetingToast] = useState<{ title: string; when: string } | null>(null);
  const alertedEventIds = useRef<Set<string>>(new Set());
  const [callToast, setCallToast] = useState<{ id: string; fromName: string; label: string; url: string | null } | null>(null);
  const alertedCallIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!session) return;

    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }

    async function heartbeat() {
      fetch("/api/presence/heartbeat", { method: "POST" }).catch(() => {});
    }
    async function pollUnread() {
      try {
        const res = await fetch("/api/messages/unread");
        if (!res.ok) return;
        const data = await res.json();
        if (prevTotal.current !== null && data.total > prevTotal.current) playNotificationSound();
        prevTotal.current = data.total;
        setUnreadTotal(data.total);
      } catch {
        // rede instavel; tenta de novo no proximo ciclo
      }
    }
    async function pollUpcomingMeetings() {
      try {
        const from = new Date(Date.now() - 60_000).toISOString();
        const to = new Date(Date.now() + 10 * 60_000).toISOString();
        const res = await fetch(`/api/events?from=${from}&to=${to}`);
        if (!res.ok) return;
        const events: { id: string; title: string; startAt: string; allDay: boolean }[] = await res.json();
        for (const ev of events) {
          if (ev.allDay || alertedEventIds.current.has(ev.id)) continue;
          alertedEventIds.current.add(ev.id);
          const when = new Date(ev.startAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
          playNotificationSound();
          setMeetingToast({ title: ev.title, when });
          setTimeout(() => setMeetingToast((cur) => (cur?.title === ev.title ? null : cur)), 20000);
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            new Notification("Reunião em breve", { body: `${ev.title} às ${when}` });
          }
        }
      } catch {
        // rede instavel; tenta de novo no proximo ciclo
      }
    }

    async function pollIncomingCalls() {
      try {
        const res = await fetch("/api/messages/incoming-calls");
        if (!res.ok) return;
        const calls: { id: string; type: "direct" | "team"; fromName: string; teamName?: string; url: string | null }[] =
          await res.json();
        for (const call of calls) {
          if (alertedCallIds.current.has(call.id)) continue;
          alertedCallIds.current.add(call.id);
          playRingtone();
          setCallToast({
            id: call.id,
            fromName: call.fromName,
            label: call.type === "team" ? `${call.fromName} · #${call.teamName}` : call.fromName,
            url: call.url,
          });
          setTimeout(() => setCallToast((cur) => (cur?.id === call.id ? null : cur)), 30000);
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            new Notification("Chamada recebida", { body: `${call.fromName} está te chamando` });
          }
        }
      } catch {
        // rede instavel; tenta de novo no proximo ciclo
      }
    }

    heartbeat();
    pollUnread();
    pollUpcomingMeetings();
    pollIncomingCalls();
    const hb = setInterval(heartbeat, 25000);
    const pu = setInterval(pollUnread, 6000);
    const pm = setInterval(pollUpcomingMeetings, 30000);
    const pc = setInterval(pollIncomingCalls, 5000);
    return () => {
      clearInterval(hb);
      clearInterval(pu);
      clearInterval(pm);
      clearInterval(pc);
    };
  }, [session]);

  useEffect(() => {
    if (!callToast) return;
    const ring = setInterval(() => playRingtone(), 1800);
    return () => clearInterval(ring);
  }, [callToast?.id]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={`glass shadow-elevated fixed inset-y-0 left-0 z-50 flex h-screen w-64 flex-col justify-between border-r border-white/60 p-4 transition-transform duration-200 ease-in-out lg:static lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-brand/[0.04] via-transparent to-accent/[0.03]" />
        <div>
          <div className="mb-5 flex items-center justify-between gap-2 border-b border-gray-100 px-1 pb-4">
            <ConsominasLogo size={30} />
            <button
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 lg:hidden"
              aria-label="Fechar menu"
            >
              ✕
            </button>
          </div>
          <nav className="flex flex-col gap-0.5">
            <Link
              href="/inicio"
              className={`mb-2 flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                pathname === "/inicio"
                  ? "bg-gradient-to-r from-brand to-brand-dark text-white shadow-soft"
                  : "text-gray-600 hover:bg-brand/[0.06] hover:text-brand-dark"
              }`}
            >
              <IconHome className="shrink-0" />
              <span className="flex-1 truncate">
                {modulo === "financeiro" ? "Financeiro" : modulo === "gestao" ? "Projetos e Gestão" : modulo === "aprovacoes_oc" ? "Aprovações de OC e requisições" : modulo === "comercial" ? "Comercial" : modulo === "diario_obra" ? "Diário de Obra SVPM" : "Módulos"}
              </span>
              {modulo && <span className="text-[10px] text-gray-400">trocar</span>}
            </Link>
            {links.map((link) => {
              const Icon = link.icon;
              const active = pathname?.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                    active
                      ? "bg-gradient-to-r from-brand to-brand-dark text-white shadow-soft"
                      : "text-gray-600 hover:bg-brand/[0.06] hover:text-brand-dark"
                  }`}
                >
                  <Icon className={`shrink-0 transition-colors ${active ? "text-white" : "text-gray-400 group-hover:text-brand"}`} />
                  <span className="flex-1 truncate">{link.label}</span>
                  {link.href === "/chat" && unreadTotal > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        active ? "bg-white/25 text-white" : "bg-accent text-white"
                      }`}
                    >
                      {unreadTotal > 99 ? "99+" : unreadTotal}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
        <SignOutButton />
      </aside>

      {meetingToast && (
        <div className="shadow-elevated fixed bottom-6 right-6 z-[100] w-80 rounded-2xl border border-white/60 bg-white/95 p-4 backdrop-blur">
          <p className="mb-1 text-xs font-semibold text-brand-dark">🔔 Reunião em breve</p>
          <p className="text-sm font-medium">{meetingToast.title}</p>
          <p className="text-xs text-gray-400">às {meetingToast.when}</p>
          <button
            onClick={() => setMeetingToast(null)}
            className="absolute right-2 top-2 text-gray-400 hover:text-gray-700"
          >
            ✕
          </button>
        </div>
      )}

      {callToast && (
        <div className="shadow-elevated fixed bottom-32 right-6 z-[100] w-80 animate-pulse rounded-2xl border border-green-200 bg-white/95 p-4 backdrop-blur">
          <p className="mb-1 text-xs font-semibold text-green-700">📞 Chamada de {callToast.fromName}</p>
          <p className="text-sm text-gray-500">{callToast.label}</p>
          <div className="mt-2 flex gap-2">
            {callToast.url && (
              <a
                href={callToast.url}
                target="_blank"
                rel="noreferrer"
                onClick={() => setCallToast(null)}
                className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
              >
                Atender
              </a>
            )}
            <button
              onClick={() => setCallToast(null)}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-xs text-gray-500 hover:bg-gray-50"
            >
              Dispensar
            </button>
          </div>
        </div>
      )}

      <MiniChatWidget />
    </>
  );
}
