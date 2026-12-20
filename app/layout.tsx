import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BolaoSena | Nosso bolão da virada",
  description: "Organize seus jogos da Mega da Virada e gere seu comprovante.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
