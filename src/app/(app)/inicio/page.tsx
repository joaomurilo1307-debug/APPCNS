import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { IconFolders, IconBarChart, IconCheckCircle, IconClipboard } from "@/components/NavIcons";
import { MODULOS } from "@/lib/acesso/catalogo";
import { modulosParaMenu } from "@/lib/acesso/servidor";

// Tela inicial: escolhe o modulo. Cada cartao aparece se a pessoa entra em ao menos um modulo do grupo (catalogo de acesso) e
// abre o primeiro modulo liberado dela.
const IDS_APROVACAO_OC = ["aprovacoes_oc", "aprovacoes_oc_todas", "aprovacoes_requisicao", "aprovadores_cc"];
const IDS_COM_CARTAO_PROPRIO = [...IDS_APROVACAO_OC, "minhas_ocs", "diario_obra_svpm", "comercial"];
const CARTOES: { grupos: string[]; ids?: string[]; href?: string; titulo: string; descricao: string; icon: any }[] = [
  {
    grupos: ["gestao"],
    titulo: "Projetos e Gestão",
    descricao: "Projetos, tarefas, sprint, Gantt, calendário, metas, PDI e relatórios.",
    icon: IconFolders,
  },
  {
    grupos: ["financeiro", "contratos", "pessoal"],
    titulo: "Financeiro e Contratos",
    descricao: "Contratos, custos e medição; para o time financeiro, também conferência de OC, programação de pagamento e SISPAG.",
    icon: IconBarChart,
  },
  {
    grupos: [],
    ids: IDS_APROVACAO_OC,
    href: "/aprovacoes/oc",
    titulo: "Aprovações de OC e requisições",
    descricao: "As ordens de compra e as requisições de estoque que aguardam a sua aprovação na Senior, e o painel geral das OCs.",
    icon: IconCheckCircle,
  },
  {
    grupos: [],
    ids: ["comercial"],
    href: "/comercial",
    titulo: "Comercial",
    descricao: "Propostas comerciais e documentos externos dos contratos: indicadores, status e vigências.",
    icon: IconBarChart,
  },
  {
    grupos: [],
    ids: ["minhas_ocs"],
    href: "/minhas-ocs",
    titulo: "Minhas OCs",
    descricao: "As ordens de compra que você emitiu na Senior: anexe documentos para os aprovadores.",
    icon: IconFolders,
  },
  {
    grupos: [],
    ids: ["diario_obra_svpm"],
    href: "/diario-obra-svpm",
    titulo: "Diário de Obra SVPM",
    descricao: "RDO de topografia: um relatório por dia no calendário, com equipe, tempo, atividades, marcos, pontos de apoio e fotos.",
    icon: IconClipboard,
  },
];

export default async function InicioPage() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  // so' os modulos que a pessoa entra E tem o que ver (contratos/custos/P0 sem nenhum centro de custo liberado nao aparecem)
  const liberados = new Set(user?.id ? await modulosParaMenu(user) : []);
  const modulos = CARTOES.flatMap((c) => {
    // as aprovacoes de OC e Minhas OCs tem cartao proprio: nao contam para abrir o cartao do Financeiro
    const candidatos = c.ids
      ? MODULOS.filter((m) => c.ids!.includes(m.id) && liberados.has(m.id))
      : MODULOS.filter((m) => c.grupos.includes(m.grupo) && !IDS_COM_CARTAO_PROPRIO.includes(m.id) && liberados.has(m.id));
    // o Custo de pessoal so' define o destino do cartao de quem nao tem mais nada nele (quem ja entrava por contratos ou financeiro segue entrando por la)
    const primeiro = candidatos.find((m) => m.grupo !== "pessoal") ?? candidatos[0];
    return primeiro ? [{ ...c, href: c.href ?? primeiro.href }] : [];
  });

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-1 text-2xl font-semibold text-gray-800">Olá, {user?.name?.split(" ")[0]}</h1>
      <p className="mb-8 text-sm text-gray-500">{modulos.length > 0 ? "Escolha o módulo que deseja acessar." : "Nenhum módulo está liberado para você ainda. Fale com o administrador."}</p>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {modulos.map((m) => {
          const Icon = m.icon;
          return (
            <Link
              key={m.href}
              href={m.href}
              className="glass shadow-soft group flex flex-col gap-3 rounded-2xl border border-white/60 p-6 transition-all hover:-translate-y-0.5 hover:shadow-elevated"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-dark text-white">
                <Icon className="h-6 w-6" />
              </span>
              <span className="text-lg font-semibold text-gray-800 group-hover:text-brand-dark">{m.titulo}</span>
              <span className="text-sm text-gray-500">{m.descricao}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
