import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// versi web: pasang service worker agar bisa dipasang ke layar utama & dibuka offline (tidak dipakai di APK)
if ("serviceWorker" in navigator && location.protocol === "https:" && !(window as any).AndroidBridge) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
}
