# BolaoSena Frontend

Frontend estático para o bolão da Mega da Virada 2026, com publicação no **Vercel**. A gravação de jogos é responsabilidade da API em **Cloudflare Workers**, com banco **D1**, no repositório https://github.com/AuronForge/bolao-sena-serverless.

## Funcionalidades

- Nome e telefone com DDD obrigatórios.
- Um ou mais jogos de seis dezenas distintas entre 01 e 60.
- Valor de R$ 6,00 por jogo e partilha igual por pessoa confirmada.
- Gravação na API antes de gerar o PDF, com reenvios identificados pela mesma chave.
- PDF com nome, contato, jogos, valor, identificador e instruções de Pix.
- Envio manual do PDF e comprovante Pix ao organizador pelo WhatsApp.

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

Não há painel administrativo ou consulta pública dos participantes. O organizador continua conferindo os comprovantes recebidos pelo WhatsApp.


## Continuidade após abrir o PDF

A preparação do PDF fica registrada no rascunho junto ao comprovante, antes de o navegador abrir ou baixar o arquivo. O botão Continuar no WhatsApp é habilitado nessa etapa e recuperado ao voltar ou recarregar a página, desde que o comprovante pertença à mesma API e aos mesmos dados e jogos. Mudanças reais no nome, contato ou jogos invalidam essa liberação; eventos de preenchimento automático com os mesmos dados normalizados a preservam. Falhas de gravação ou de preparação do primeiro PDF mantêm o botão bloqueado.

Comprovantes locais de versões anteriores podem baixar o PDF novamente para registrar esse estado, reutilizando o identificador já gravado. O envio dos anexos continua manual e respeita o prazo do bolão.

Os testes de interface executam o app com JSDOM e módulos VM do Node, simulando a gravação e a entrega do PDF; não enviam dados para a API de produção nem abrem WhatsApp. Os testes separados de PDF usam o jsPDF e as fontes reais.
