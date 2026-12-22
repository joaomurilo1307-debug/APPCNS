# Diário de Obra SVPM no celular (22/12/2026)

O Diário se instala como aplicativo (PWA) e funciona sem internet. É o mesmo sistema: mesmo login, mesmas permissões, mesmo banco, e atualiza junto com o deploy.

## Instalar
Com internet, entrar uma vez em `https://gestao.consominas.com.br/diario-obra-svpm`:
- **Android (Chrome):** menu ⋮ > "Instalar app" (ou "Adicionar à tela inicial").
- **iPhone (Safari):** Compartilhar > "Adicionar à Tela de Início". Depois, abrir pelo ícone e **entrar de novo**: no iPhone o aplicativo instalado não aproveita o login nem os dados do Safari.

Antes de ir para a obra, abrir o Diário pelo ícone uma vez com internet: é aí que a tela, as listas e os últimos relatórios ficam no aparelho.

## Sem internet
- **Funciona:** abrir o Diário, preencher, salvar, assinar, anexar fotos, cadastrar cliente/obra/pessoa, consultar os últimos relatórios e copiar o dia anterior.
- **Precisa de rede:** o primeiro acesso, o login, ver fotos que já estão no sistema, remover arquivo já enviado, renomear ou tirar cadastro da lista, e os outros módulos.
- **Envio:** automático quando o sinal volta, **com o Diário aberto** (o iPhone não deixa enviar com o aplicativo fechado). A faixa amarela mostra o que falta; "Enviar agora" força.
- **Acesso vencido em campo:** dá para continuar preenchendo; ao entrar de novo, tudo é enviado.
- **Dois preencheram o mesmo dia:** nada é sobrescrito. A tela mostra as duas versões e a pessoa escolhe.
- **Página fechada no meio do preenchimento:** o rascunho volta ao abrir o dia.
- Não limpar os dados do navegador nem desinstalar com itens esperando envio: eles só existem naquele aparelho.

## Como funciona
| Peça | Onde |
|---|---|
| Fila e regras (puro, testado) | `src/lib/diarioObra/filaOffline.ts`, `tests/diario-obra-offline.test.ts` |
| IndexedDB, redução das fotos, cópia da tela | `src/lib/diarioObra/aparelho.ts` |
| Abrir sem rede | `public/sw.js` (só lê o cache `diario-obra-tela-v1`; `/api/*` nunca é guardado ali) |
| Avisos e conflito | `src/components/diarioObra/AvisosOffline.tsx` |
| Nome, ícone e manifesto | `public/diario-obra.webmanifest`, `src/app/(app)/diario-obra-svpm/layout.tsx` |

- Salvar grava **primeiro** no aparelho; o item só sai da fila quando o servidor confirma.
- `PUT /api/diario-obra-svpm/AAAA-MM-DD` aceita `base` (o `atualizadoEm` que a tela tinha): versão diferente responde 409 com o relatório atual. Sem `base`, grava como antes.
- `POST .../anexos` aceita `ids` (UUID por arquivo): reenviar a mesma foto não duplica.
- Foto acima de 900 KB vira JPEG de até 2000 px. Isso remove os metadados do arquivo (GPS e hora da câmera).
- Os dados ficam separados por usuário no aparelho. "Sair" apaga a tela e as cópias de leitura; o que falta enviar fica. O navegador não criptografa esses dados: o aparelho deve ter bloqueio de tela.
- O modo sem internet só existe no build de produção (`next build` + `next start`), não no `next dev`.
