import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { escopoDeCustos } from "@/lib/custos/acesso";
import { PESO_PESSOAS_PADRAO } from "@/lib/rateioAdm/calculo";
import { rateioAdmDoBanco } from "@/lib/rateioAdm/servidor";

// Aba "Rateio ADM" do custo de pessoal (CONFERENCIA, so' leitura): o custo de pessoal que fica nos nucleos ADM dividido entre os contratos, mes a mes, pelo peso
// 60% pessoas + 40% faturamento bruto (src/lib/rateioAdm). So' agregados: nenhum nome de pessoa sai daqui. Nao entra nas outras telas.
// Precisa do modulo restrito "custo_pessoal" (custo de pessoal) e do "medicao" (faturamento por contrato); e como o peso de um contrato depende de TODOS os outros, so' vale
// para quem ve todos os centros de custo (senao o faturamento de contratos fora do acesso apareceria na conta).
//   ?pp=60        peso da parcela de pessoas, de 0 a 100 (o faturamento e' o que falta); padrao 60
//   ?semNota=0    nao conta o medido ainda sem nota no faturamento; padrao conta (receita bruta da tela de Resultado Operacional)
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  for (const modulo of ["custo_pessoal", "medicao"] as const) {
    const negado = await negarSemModulo(user, modulo);
    if (negado) return negado;
  }
  const escopo = await escopoDeCustos(prisma, user);
  if (!escopo.todos) return NextResponse.json({ error: "O rateio ADM usa o faturamento de todos os contratos: só aparece para quem vê todos os centros de custo." }, { status: 403 });

  const url = new URL(req.url);
  const pp = url.searchParams.get("pp");
  let pesoPessoas = PESO_PESSOAS_PADRAO;
  if (pp !== null) {
    if (!/^\d{1,3}$/.test(pp) || Number(pp) > 100) return NextResponse.json({ error: "Peso de pessoas inválido (use um número de 0 a 100)" }, { status: 400 });
    pesoPessoas = Number(pp) / 100;
  }
  const comSemNota = url.searchParams.get("semNota") !== "0";

  const resposta = await rateioAdmDoBanco(prisma, { pesoPessoas, comSemNota });
  return NextResponse.json(resposta, { headers: { "Cache-Control": "private, no-store" } });
}
