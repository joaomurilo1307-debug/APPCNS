import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { lerCadastro } from "@/lib/diarioObra/cadastros";
import { alterarCadastro, desativarCadastro, listarCadastros } from "@/lib/diarioObra/servidor";

// PATCH altera nome/funcao; DELETE tira da lista (desativa, sem apagar). Os relatorios ja gravados nao mudam.

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  const lido = lerCadastro(await req.json().catch(() => null));
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 });
  const user = session!.user as any;
  const r = await alterarCadastro(params.id, lido.nome, lido.funcao, { id: user.id, nome: user.name ?? null });
  if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 409 });
  return NextResponse.json({ cadastros: await listarCadastros() });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  const user = session!.user as any;
  if (!(await desativarCadastro(params.id, { id: user.id, nome: user.name ?? null }))) return NextResponse.json({ error: "Cadastro não encontrado." }, { status: 404 });
  return NextResponse.json({ cadastros: await listarCadastros() });
}
