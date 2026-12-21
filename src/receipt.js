import { currentPool, deadlineText } from "./pool-context.js";
import {
  PRICE_CENTS,
  formatMoney,
  formatNumber,
  formatPhone,
  validateParticipant,
} from "./model.js";

export function createReceiptPdf(jsPDF, receipt, regularFont, boldFont) {
  const error = validateParticipant(receipt);
  if (error) throw new Error(error);
  const doc = new jsPDF({
    unit: "pt",
    format: "a4",
    compress: true,
    putOnlyUsedFonts: true,
  });
  doc.addFileToVFS("BolaoSans.ttf", regularFont);
  doc.addFont("BolaoSans.ttf", "BolaoSans", "normal");
  doc.addFileToVFS("BolaoSansBold.ttf", boldFont);
  doc.addFont("BolaoSansBold.ttf", "BolaoSans", "bold");
  doc.setProperties({
    title: `BolaoSena - ${receipt.id}`,
    subject: "Resumo particular dos jogos - aguardando confirmação",
    author: "BolaoSena",
    creator: "BolaoSena",
  });
  const W = 595.28,
    H = 841.89,
    margin = 40,
    width = W - margin * 2;
  const green = [7, 91, 72],
    ink = [24, 46, 40],
    muted = [90, 110, 99];
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date(receipt.createdAt));
  let y = 0;
  const text = (
    content,
    x,
    yy,
    size = 10,
    bold = false,
    color = ink,
    opts = {},
  ) => {
    doc.setFont("BolaoSans", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.text(String(content), x, yy, opts);
  };
  const paragraph = (
    content,
    size = 9.5,
    bold = false,
    color = muted,
    lineHeight = 15,
  ) => {
    doc.setFont("BolaoSans", bold ? "bold" : "normal");
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(content, width - 24);
    for (const line of lines) {
      ensureSpace(lineHeight);
      text(line, margin + 12, y, size, bold, color);
      y += lineHeight;
    }
  };
  const header = () => {
    doc.setFillColor(...green);
    doc.rect(0, 0, W, 94, "F");
    text("BolaoSena", margin, 40, 24, true, [255, 255, 255]);
    text("MEGA-SENA · 6 DEZENAS", W - margin, 37, 8, true, [212, 243, 153], {
      align: "right",
    });
    doc.setFontSize(10);
    const poolLines = doc.splitTextToSize(currentPool.name, width);
    poolLines
      .slice(0, 2)
      .forEach((line, i) =>
        text(line, margin, 69 + i * 13, 10, true, [255, 255, 255]),
      );
    text("PARTICIPANTE", margin, 121, 8, true, muted);
    doc.setFont("BolaoSans", "bold");
    doc.setFontSize(13);
    const nameLines = doc.splitTextToSize(receipt.name, width);
    for (let i = 0; i < nameLines.length; i++)
      text(nameLines[i], margin, 142 + i * 17, 13, true);
    text(
      `Contato: ${formatPhone(receipt.phone)}`,
      margin,
      160 + (nameLines.length - 1) * 17,
      10,
      false,
      muted,
    );
    const offset = nameLines.length * 17;
    text(`Identificador: ${receipt.id}`, margin, 165 + offset, 8.5, true);
    text(
      `Gerado em ${date} (Brasília)`,
      margin,
      181 + offset,
      8.5,
      false,
      muted,
    );
    doc.setFillColor(255, 245, 222);
    doc.roundedRect(margin, 198 + offset, width, 42, 5, 5, "F");
    text(
      receipt.status === "cancelled"
        ? "REGISTRO CANCELADO PELO ORGANIZADOR"
        : receipt.status === "confirmed"
          ? "CONFERIDO PELO ORGANIZADOR · RESUMO PARTICULAR"
          : "AGUARDANDO CONFIRMAÇÃO DO ORGANIZADOR",
      margin + 12,
      216 + offset,
      9,
      true,
      [108, 75, 20],
    );
    text(
      "Este documento não comprova pagamento ou aposta registrada na CAIXA.",
      margin + 12,
      231 + offset,
      8,
      false,
      [108, 75, 20],
    );
    y = 267 + offset;
  };
  const newPage = () => {
    doc.addPage();
    header();
  };
  const ensureSpace = (size) => {
    if (y + size > H - 60) newPage();
  };
  const tableHeader = () => {
    doc.setDrawColor(210, 224, 215);
    doc.line(margin, y, W - margin, y);
    text("JOGO", margin + 3, y + 17, 8, true, muted);
    text("DEZENAS ESCOLHIDAS", margin + 69, y + 17, 8, true, muted);
    text("VALOR", W - margin - 3, y + 17, 8, true, muted, { align: "right" });
    y += 31;
  };
  header();
  tableHeader();
  receipt.games.forEach((game, index) => {
    if (y + 43 > H - 60) {
      newPage();
      tableHeader();
    }
    if (index % 2 === 0) {
      doc.setFillColor(244, 248, 245);
      doc.roundedRect(margin, y - 3, width, 38, 3, 3, "F");
    }
    text(
      String(index + 1).padStart(2, "0"),
      margin + 9,
      y + 21,
      10,
      true,
      muted,
    );
    [...game]
      .sort((a, b) => a - b)
      .forEach((n, j) => {
        const x = margin + 82 + j * 47;
        doc.setFillColor(229, 241, 232);
        doc.circle(x, y + 15, 13, "F");
        text(formatNumber(n), x, y + 18, 9, true, green, { align: "center" });
      });
    text(formatMoney(PRICE_CENTS), W - margin - 9, y + 20, 9, false, ink, {
      align: "right",
    });
    y += 43;
  });
  y += 14;
  ensureSpace(64);
  doc.setFillColor(...green);
  doc.roundedRect(margin, y, width, 52, 5, 5, "F");
  text(
    `${receipt.games.length} ${receipt.games.length === 1 ? "jogo" : "jogos"} de 6 dezenas`,
    margin + 14,
    y + 30,
    10,
    true,
    [255, 255, 255],
  );
  text(
    `Total: ${formatMoney(receipt.games.length * PRICE_CENTS)}`,
    W - margin - 14,
    y + 31,
    15,
    true,
    [255, 255, 255],
    { align: "right" },
  );
  y += 77;
  ensureSpace(122);
  text("DADOS PARA O PIX", margin + 12, y, 9, true, green);
  y += 21;
  paragraph(`Chave Pix: ${currentPool.pixKey}`, 11, true, ink, 17);
  y += 2;
  paragraph(`Favorecido: ${currentPool.beneficiary}`, 10, false, ink);
  y += 6;
  paragraph(
    "Confira o favorecido no aplicativo do seu banco antes de concluir o pagamento.",
    8.5,
  );
  y += 17;
  ensureSpace(160);
  text("COMO EFETIVAR SUA PARTICIPAÇÃO", margin + 12, y, 9, true, green);
  y += 21;
  paragraph("1. Faça o Pix do valor total dos seus jogos.");
  y += 4;
  paragraph(
    `2. Envie este PDF e o comprovante do Pix para +${currentPool.whatsapp}.`,
  );
  y += 4;
  paragraph(
    `3. Os jogos e o pagamento devem ser enviados até ${deadlineText()} (horário de Brasília).`,
    9.5,
    true,
    ink,
  );
  y += 4;
  paragraph(
    "4. Aguarde a conferência e a confirmação do organizador pelo WhatsApp.",
  );
  y += 18;
  ensureSpace(125);
  text("PARTILHA DO PRÊMIO", margin + 12, y, 9, true, green);
  y += 20;
  paragraph(
    "O prêmio total do bolão será dividido igualmente entre as pessoas confirmadas, independentemente da quantidade de jogos de cada uma.",
  );
  y += 13;
  paragraph(
    "Este é um resumo particular dos jogos, não um bilhete oficial da CAIXA. A geração deste PDF não confirma pagamento, participação ou registro das apostas.",
    8.5,
  );
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(220, 230, 224);
    doc.line(margin, H - 42, W - margin, H - 42);
    text(receipt.id, margin, H - 26, 7, false, muted);
    text(`Página ${page} de ${pages}`, W - margin, H - 26, 7, false, muted, {
      align: "right",
    });
  }
  return doc;
}
