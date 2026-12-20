# BolaoSena

Site para preparar jogos simples da Mega da Virada 2026, gravar os jogos com nome e contato e gerar comprovantes em PDF.

## Fluxo

1. O participante informa nome e celular ou telefone com DDD.
2. Adiciona um ou mais jogos, cada um com seis dezenas distintas de 01 a 60.
3. Ao baixar o comprovante, o servidor valida e grava os dados no banco D1. O PDF usa o identificador e a data dessa gravação.
4. O participante faz o Pix e envia o PDF e o comprovante de pagamento para o organizador.
5. O registro permanece pendente de conferência. Gravar os jogos não confirma pagamento ou participação.

Cada jogo custa R$ 6,00. O prêmio será dividido igualmente entre as pessoas confirmadas, independentemente da quantidade de jogos. Jogos e pagamento devem ser enviados até **28/12/2026 às 12h (horário de Brasília)**. Pix celular `11979830357`, José Eduardo Trindade e Marques. WhatsApp: `+55 11 97983-0357`.

## Dados e regras do servidor

- Nome, contato normalizado, dezenas, quantidade de jogos, valor total, status, identificador e data são gravados na tabela `participations`.
- O valor e o horário são calculados no servidor. Enviar um valor ou horário diferente pelo navegador não altera o registro.
- Repetições com a mesma chave de envio e os mesmos dados retornam o mesmo comprovante, sem duplicar a gravação. A chave é única no banco.
- Cada novo conjunto enviado gera um registro pendente. Alterar o rascunho local não apaga um envio anterior; o organizador confere o comprovante recebido pelo WhatsApp.
- Novos registros são bloqueados após o prazo. Comprovantes já gravados e salvos no navegador continuam disponíveis para baixar.
- O rascunho local é uma conveniência. A gravação durável ocorre somente após resposta de sucesso da API.
- Não há endpoint público de consulta por nome ou telefone, nem listagem dos participantes. A conferência do banco é restrita ao proprietário pelas ferramentas de hospedagem; não há painel administrativo nesta versão.
- Os comprovantes Pix são enviados manualmente pelo WhatsApp. Não há integração bancária ou upload de comprovantes no site.

## Estrutura

- `frontend/index.html`: página do participante.
- `public/`: JavaScript da interface, CSS, gerador de PDF e fontes locais.
- `lib/model.js`: regras compartilhadas entre navegador e servidor. `public/model.js` é gerado por `scripts/sync-frontend.mjs`.
- `server/participations.js`: validação e gravação, com parâmetros SQL vinculados.
- `app/api/participations/route.ts`: endpoint POST `/api/participations`.
- `db/schema.ts` e `drizzle/`: esquema e migrações versionadas.
- `worker/`, `vite.config.ts` e `scripts/`: execução e build do Vinext/Cloudflare Workers.

## Executar localmente

Requisitos: Node.js 24 e npm. Para extrair e validar o texto dos PDFs nos testes, instale também o Poppler (`sudo apt-get install poppler-utils` no Ubuntu/WSL).

```bash
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_moaning_bug.sql
npm run dev
```

Abra o endereço informado pelo servidor. A migração é aplicada apenas na primeira preparação do banco local. Novas alterações de esquema precisam de novas migrações. O banco local e o de produção são separados.

```bash
npm test
npm run build
```

Os testes verificam persistência após reabrir o banco, obrigatoriedade e normalização do contato, validação das dezenas, valor calculado, idempotência, prazo no servidor, tratamento de falhas e conteúdo dos PDFs.

## Publicação

A aplicação agora precisa do Worker e do binding D1 `DB`. Servir apenas arquivos estáticos não permite gravar os jogos. O manifesto `.openai/hosting.json` declara a configuração da hospedagem. As migrações são incluídas no build e aplicadas na publicação via Sites.

O GitHub contém o código; a implantação automática não é configurada por esta alteração. Não versionar `.wrangler/`, `.sites-runtime/`, arquivos de ambiente ou dados reais de participantes.

jsPDF e DejaVu Sans mantêm suas licenças em `public/assets/`. As regras oficiais estão em https://loterias.caixa.gov.br/Paginas/Mega-Sena.aspx.
