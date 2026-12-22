# Assistente CNS1 (fase 1)

Tela `/assistente` (menu "Assistente CNS1"): um agente de análise, **só leitura**, para pessoas liberadas uma a uma (módulo restrito `assistente`, em Usuários > Acesso).

## Como funciona
1. A pessoa pergunta. A rota `POST /api/assistente` confere a sessão, o módulo, a configuração e a cota, e chama a API de mensagens da Anthropic (SDK oficial) com a chave e o modelo das variáveis de ambiente.
2. Quando o modelo precisa de um número, pede uma ferramenta. O servidor a executa **chamando a rota da tela com o cookie da própria pessoa** (`/api/resultado-operacional`, `/api/custos-conta`, `/api/medicao`, `/api/comercial`). Vale exatamente o que a pessoa já vê. O modelo nunca informa usuário, papel nem centro de acesso.
3. A resposta volta em streaming (texto simples, sem markdown). Se a pessoa fecha a aba, a chamada à API e as leituras internas são canceladas. O histórico enviado é normalizado no servidor (`src/lib/assistente/entrada.ts`): no máximo as últimas 20 mensagens, respostas vazias descartadas, respostas antigas cortadas em 4.000 caracteres; o limite de 4.000 vale só para a pergunta nova. Todo número vem com um link "Ver a conta" montado pelo servidor.

## Limites (de propósito)
- Contas de prestadores PJ também ficam fora do custo por conta (a resposta diz "sem folha e sem PJ").
- Não existe ferramenta de escrita, de SQL livre, nem de folha, PJ ou timesheet por pessoa (mesmo para quem tem `custo_pessoal` ou `pjs_cadastro`). As respostas das rotas passam por uma lista de campos permitidos (`src/lib/assistente/projecao.ts`).
- `GET /api/contratos` não é usada: ela cria fichas de contrato ao ser lida.
- Receita e custo vêm separados e **antes** do pessoal, do rateio ADM e dos impostos da empresa; o número oficial é o da tela Resultado operacional / Rito de Gestão.
- Texto que volta das ferramentas é dado, nunca instrução; links na resposta só valem para telas do catálogo.

## Configuração (variáveis de ambiente, nunca no código)
`ANTHROPIC_API_KEY`, `ASSISTENTE_MODELO`, `ASSISTENTE_LIGADO=1`; opcionais: `ASSISTENTE_ESFORCO`, `ASSISTENTE_MAX_TOKENS`, `ASSISTENTE_MAX_VOLTAS`, `ASSISTENTE_LIMITE_DIA` (padrão 30 perguntas por pessoa por dia), `ASSISTENTE_TETO_PERGUNTAS_MES` (padrão 1500 perguntas por mês somando todos; 0 desliga; o teto firme em dinheiro é o limite de gasto do workspace no Console da Anthropic), `ASSISTENTE_URL_INTERNA` (padrão `http://127.0.0.1:3000`). Sem chave, sem modelo ou sem `ASSISTENTE_LIGADO`, a tela mostra "Assistente não configurado".

## Auditoria
Tabela `AuditLog`: `assistente.pergunta`, `assistente.ferramenta`, `assistente.resposta`, `assistente.erro`, `assistente.recusa`, `assistente.cota`, `assistente.cancelada`. A cota (perguntas por pessoa por dia e por mês) é contada nelas. Não há tabela nova.

## Desligar / reverter
Tirar `ASSISTENTE_LIGADO` ou a chave; ou reverter o PR.

## Testes
`tests/assistente.test.ts` (cliente simulado, dados inventados): módulo restrito, ferramentas só de leitura, filtro de campos de pessoal, pessoa sem módulo, centro que a pessoa não vê, entrada com campo de identidade, erro de rota, injeção em texto, laço (ferramenta, recusa, limite de uso 429, indisponível, rede, corte por tamanho, excesso de voltas), cota e configuração, conversa longa e normalização da entrada, cancelamento, fim sem texto, parada inesperada, ponto de cache e conta PJ omitida.
