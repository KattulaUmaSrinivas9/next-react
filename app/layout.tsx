import type { Metadata } from "next";
import "./globals.css";
import { ReactNode } from "react";
import Chatbot from "@/components/chatbot";
import { ProductTransitionProvider } from "@/components/navigation/product-transition";

export const metadata: Metadata = {
  title: "Uma Srinivas | UI Full Stack Engineer",
  description: "Portfolio of Uma Srinivas — UI full stack engineer building thoughtful interfaces and scalable systems.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ProductTransitionProvider>
          {children}
          <Chatbot />
        </ProductTransitionProvider>
      </body>
    </html>
  );
}
