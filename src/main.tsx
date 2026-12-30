import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AppErrorBoundary } from "./error-boundary";
import "@fontsource-variable/anek-latin/wdth.css";
import "./design/tokens.css";
import "./design/base.css";
import "./design/shell.css";
import "./design/components.css";
import "./design/pages.css";
import "./design/responsive.css";
import "./design/disti.css";
import "./design/story.css";
import "./design/calendar.css";
import "./design/brands.css";
import "./design/statement.css";
import "./design/voice.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);
