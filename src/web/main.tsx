import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

document.body.classList.add("rune-watermark");

declare global {
  interface Window {
    Telegram?: { WebApp?: { ready: () => void; expand: () => void; initData: string; initDataUnsafe?: { user?: { language_code?: string } } } };
  }
}

window.Telegram?.WebApp?.ready();
window.Telegram?.WebApp?.expand();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
