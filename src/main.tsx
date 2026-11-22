import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@blocknote/mantine/style.css";
import "./styles.css";
import { App } from "./App";
import { AuthGate } from "./components/AuthGate";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthGate>
      <App />
    </AuthGate>
  </StrictMode>,
);
