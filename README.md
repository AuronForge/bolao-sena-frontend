# BolaoSena

Site estático para participantes prepararem jogos simples da Mega da Virada 2026, calcularem o Pix e baixarem um resumo em PDF. Nenhuma participação é confirmada automaticamente.

## Regras

- Cada jogo: seis dezenas distintas de 01 a 60; R$ 6,00 por jogo.
- Uma ou mais apostas por pessoa. Prêmio dividido igualmente por pessoa confirmada.
- Jogos e pagamento até **28/12/2026 às 12h, America/Sao_Paulo**.
- Pix celular: `11979830357`, José Eduardo Trindade e Marques.
- Envio manual do PDF e comprovante do Pix para `+55 11 97983-0357`.
- A confirmação e o registro oficial das apostas dependem do organizador.

## Funcionamento

Arquivos servidos de `dist/`, sem backend. O rascunho permanece em `localStorage` no dispositivo do participante. O PDF é gerado no navegador com jsPDF e fontes locais. Não há integração bancária, upload ou envio automático ao WhatsApp. O link abre uma mensagem preenchida; o participante anexa os dois PDFs/comprovantes manualmente. Não há painel administrativo ou cadastro central nesta versão.

O bloqueio de novos jogos após o prazo usa o relógio do dispositivo e serve à interface, não constitui validação do horário de recebimento. O organizador deve conferir no WhatsApp se jogos e pagamento chegaram dentro do prazo. PDFs de jogos previamente salvos continuam disponíveis para download depois do encerramento. O status do documento é sempre "Aguardando confirmação do organizador".

O identificador ajuda a reconciliar a mensagem e o PDF; não é um recibo autenticado. Baixar novamente um PDF sem alterar o nome ou jogos preserva o identificador e a data. Alterações exigem gerar um novo documento.

## Executar localmente

Requisitos: Node.js 24, npm e Python 3 para servir os arquivos estáticos.

```bash
git clone https://github.com/AuronForge/bolao-sena-frontend.git
cd bolao-sena-frontend
npm ci
python3 -m http.server 4173 --directory dist
```

Abra http://localhost:4173 no navegador. O código usa módulos ES e deve ser servido por HTTP, em vez de abrir o HTML diretamente.

## Validação

Os testes de PDF também precisam do `pdftotext`, fornecido pelo pacote Poppler. No Ubuntu/WSL: `sudo apt-get install poppler-utils`. Depois, execute `npm test`.

`npm test` verifica regras, valor, fechamento do prazo, identificação e geração dos PDFs, incluindo múltiplas páginas.

Dependência jsPDF fixada no lockfile. A cópia UMD e a licença em `dist/assets` permitem geração sem CDN. Fontes DejaVu Sans e licença acompanham os arquivos. Para atualizar o jsPDF, instalar e copiar `node_modules/jspdf/dist/jspdf.umd.min.js` para `dist/assets/`.

Fontes oficiais das regras: https://loterias.caixa.gov.br/Paginas/Mega-Sena.aspx e https://www.caixa.gov.br/jogo-responsavel/Paginas/default.aspx (consultadas em 20/12/2026).

## Publicação

O site é estático e pode ser hospedado servindo a pasta `dist/`. Não há etapa de compilação. Todos os scripts, fontes e bibliotecas usados pelo site estão nessa pasta; a geração dos PDFs não depende de CDN.

Este repositório contém a versão atual do frontend. A criação do repositório não configura implantação automática nem sincronização com a hospedagem existente.
