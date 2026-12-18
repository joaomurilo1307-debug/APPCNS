import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao, negarSemModulo } from "@/lib/acesso/servidor";
import { lerCadastro } from "@/lib/diarioObra/cadastros";
import { cadastrar, listarCadastros } from "@/lib/diarioObra/servidor";

// Cadastros do Diario de Obra SVPM (listas de cliente, obra, empresa, pessoas e funcoes). GET le (quem ve o modulo); POST cadastra (quem edita).

export async function GET() {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  return NextResponse.json({ cadastros: await listarCadastros() });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  const lido = lerCadastro(await req.json().catch(() => null));
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 });
  const user = session!.user as any;
  const r = await cadastrar(lido.tipo, lido.nome, lido.funcao, { id: user.id, nome: user.name ?? null });
  if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 409 });
  return NextResponse.json({ id: r.id, cadastros: await listarCadastros() }, { status: 201 });
}
