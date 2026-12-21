import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@blocknote/mantine/style.css";
import "@fontsource-variable/noto-sans-kr";
import "./styles.css";
import { App } from "./App";
import { AuthGate } from "./components/AuthGate";
import { PolicyPage, policyAt } from "./components/PolicyPage";
import { watchErrors } from "./data/errorLog";

watchErrors();

const policy = policyAt(window.location.pathname);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {policy ? (
      <PolicyPage kind={policy} />
    ) : (
      <AuthGate>
        <App />
      </AuthGate>
    )}
  </StrictMode>,
);
