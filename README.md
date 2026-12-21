# BolaoSena Frontend

Frontend estático para o bolão da Mega da Virada 2026, com publicação no **Vercel**. A gravação de jogos é responsabilidade da API em **Cloudflare Workers**, com banco **D1**, no repositório https://github.com/AuronForge/bolao-sena-serverless.

## Funcionalidades

- Nome e telefone com DDD obrigatórios.
- Um ou mais jogos de seis dezenas distintas entre 01 e 60.
- Valor de R$ 6,00 por jogo e partilha igual por pessoa confirmada.
- Gravação na API antes de gerar o PDF, com reenvios identificados pela mesma chave.
- PDF com nome, contato, jogos, valor, identificador e instruções de Pix.
- Envio manual do PDF e comprovante Pix ao organizador pelo WhatsApp.
- Área do gestor com login por e-mail e senha, tratamento de rate limit e encerramento de sessão.
- Listagem protegida e paginada de comprovantes, com nome, contato, data, valor, situação e detalhes dos jogos.

Jogos e pagamento devem ser enviados até **28/12/2026 às 12h (Brasília)**. Gerar o PDF e gravar os jogos não confirma pagamento ou participação.

## Estrutura

| Diretório | Responsabilidade |
| --- | --- |
| `src/` | HTML, estilos, regras de interface, cliente HTTP e geração de PDF |
| `public/assets/` | jsPDF, fontes locais e respectivas licenças |
| `scripts/build.mjs` | Build estático e configuração pública da URL da API |
| `tests/` | Regras, PDF e integração HTTP |
| `dist/` | Saída gerada para o Vercel, ignorada pelo Git |

Este repositório não executa o servidor nem acessa o banco diretamente.

## Executar localmente

Requisitos: Node.js 24.15 ou superior e npm. Os testes de PDF também usam `pdftotext`, do Poppler (`sudo apt-get install poppler-utils` no Ubuntu/WSL).

```bash
npm ci
```

Copie `.env.example` para `.env.local` e informe o endereço da API. Para a API local: `API_BASE_URL=http://127.0.0.1:8787`. Depois:

```bash
npm run build
npm run preview
```

A prévia usa `http://127.0.0.1:4173`. A API precisa estar rodando separadamente; veja o README do repositório serverless. Configure no Worker as origens do frontend local.

```bash
npm test
```

## Produção

- Site público: https://bolao-sena-frontend.vercel.app
- Área do gestor: https://bolao-sena-frontend.vercel.app/gestor/
- API: https://bolao-sena-serverless.edu-temarques.workers.dev
- Disponibilidade da API: https://bolao-sena-serverless.edu-temarques.workers.dev/health

O projeto `bolao-sena-frontend` está publicado no escopo `eduk29s-projects` do Vercel. A variável pública `API_BASE_URL` foi configurada em Production e Preview. O Worker usa o D1 `bolao-sena` da conta Cloudflare do organizador. O repositório frontend é público por decisão do organizador para usar o plano Hobby; o repositório serverless permanece privado.

## Publicar no Vercel

1. Importe `AuronForge/bolao-sena-frontend` no escopo desejado do Vercel.
2. Framework Preset: **Other**. Root Directory: raiz do repositório.
3. Configure `API_BASE_URL` em Production e, se necessário, Preview, com a origem HTTPS real do Worker publicado, sem caminhos, chaves ou parâmetros.
4. Instalação: `npm ci`; build: `npm run build`; saída: `dist`. O arquivo `vercel.json` já define esses valores.
5. Na Cloudflare, inclua a origem exata do site Vercel em `ALLOWED_ORIGINS` e publique essa configuração no Worker.

O build exige `API_BASE_URL`. Essa URL é pública e é gravada em `config.js`. Não inserir tokens ou senhas nessa variável. Os dados do D1 e as credenciais Cloudflare ficam exclusivamente no servidor.

Cada URL de Preview do Vercel é uma origem diferente. Para gravar jogos a partir dela, é necessário autorizá-la explicitamente no Worker. Não usar `*` como origem de produção.

A integração Git do Vercel com repositório privado de uma organização pode depender do plano da equipe. Se a importação informar restrição de plano, avaliar essa decisão antes de alterar a visibilidade do repositório.

## Hospedagem anterior

A prévia existente do ChatGPT Sites usa uma cópia separada do projeto, com API e D1 próprios. A publicação no Vercel não muda essa hospedagem. O site público acima já aponta para o Worker e para o banco da conta Cloudflare do organizador. Não houve transferência de registros do banco anterior.

## Fluxo de gravação

O rascunho permanece no navegador até a resposta da API. Falhas de rede mantêm os dados e a chave para nova tentativa. O PDF só é gerado com confirmação compatível com nome, contato, jogos e valor enviados. Comprovantes em cache são associados à origem da API que gravou os dados.

O painel em `/gestor/` consulta a API autenticada, inclusive após o prazo de novos jogos. A lista permite escolher 10, 25, 50 ou 100 comprovantes por página e abrir as dezenas de cada registro. O total de comprovantes considera toda a listagem; os totais de jogos e valores consideram apenas a página exibida, conforme os rótulos da interface. A conferência dos comprovantes recebidos pelo WhatsApp continua manual; o organizador pode registrar conferência manual ou cancelamento, com observação e histórico nos detalhes do comprovante.

## Acesso do gestor

Use uma conta administrativa provisionada na API. Não existe cadastro público ou criação de senha pelo frontend; consulte o comando `npm run manager:create -- --remote` e as instruções administrativas no [repositório serverless](https://github.com/AuronForge/bolao-sena-serverless). Não coloque credenciais em arquivos do frontend ou variáveis públicas do Vercel.

A sessão dura até uma hora e o token permanece apenas na memória da página. Recarregar exige novo login. Sair limpa imediatamente os dados exibidos e solicita a revogação da sessão na API; uma falha nessa solicitação é informada ao gestor. Respostas de sessão expirada também limpam a listagem. O rate limit é aplicado pela API; a interface exibe o tempo de espera informado pelo serviço.

Os testes do gestor simulam login, paginação, detalhes, falhas de rede, rate limit, expiração, logout e respostas atrasadas, sem usar contas reais ou acessar registros de produção.


## Continuidade após abrir o PDF

A preparação do PDF fica registrada no rascunho junto ao comprovante, antes de o navegador abrir ou baixar o arquivo. O botão Continuar no WhatsApp é habilitado nessa etapa e recuperado ao voltar ou recarregar a página, desde que o comprovante pertença à mesma API e aos mesmos dados e jogos. Mudanças reais no nome, contato ou jogos invalidam essa liberação; eventos de preenchimento automático com os mesmos dados normalizados a preservam. Falhas de gravação ou de preparação do primeiro PDF mantêm o botão bloqueado.

Comprovantes locais de versões anteriores podem baixar o PDF novamente para registrar esse estado, reutilizando o identificador já gravado. O envio dos anexos continua manual e respeita o prazo do bolão.

Os testes de interface executam o app com JSDOM e módulos VM do Node, simulando a gravação e a entrega do PDF; não enviam dados para a API de produção nem abrem WhatsApp. Os testes separados de PDF usam o jsPDF e as fontes reais.


## Bolões por organizador

Após entrar em `/gestor/`, a página **Meus bolões** lista exclusivamente os bolões do organizador autenticado. É possível criar e editar rascunhos com nome, prazo no horário de Brasília, chave Pix, favorecido e WhatsApp. Abrir congela esses dados e libera o link `/?bolao=<id>`; encerrar bloqueia novos jogos de forma definitiva. As regras continuam sendo seis dezenas, R$ 6,00 por jogo e partilha igual por pessoa confirmada. O prazo e o Pix originais acima se referem somente ao bolão original.

Nos detalhes de cada comprovante, o organizador pode confirmar manualmente o recebimento ou cancelar a participação com observação obrigatória. A confirmação exige ciência de que os jogos e o Pix foram conferidos no banco. O histórico é consultado no mesmo detalhe. O painel não integra pagamento bancário, não calcula/transfere prêmios e não registra apostas na CAIXA.

A página dos participantes carrega os dados públicos do bolão antes de permitir o uso; uma falha bloqueia os jogos sem apresentar o Pix de outro bolão. Nome, prazo, Pix e WhatsApp do bolão escolhido também são utilizados no PDF e na mensagem de WhatsApp. Cada bolão tem seu rascunho local separado; o bolão original preserva o rascunho anterior.

**Ordem de ativação:** aplicar a migração `0004_pools.sql` e publicar a nova API Cloudflare antes de publicar este frontend. O frontend anterior não é uma ferramenta para administrar vários bolões. Consulte [o procedimento e os endpoints da API](https://github.com/AuronForge/bolao-sena-serverless/blob/main/docs/pools.md), incluindo a atribuição do bolão original caso ainda não tenha proprietário.
