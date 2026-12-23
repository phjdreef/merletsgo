import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.js";
import { LocalizedError } from "../shared/i18n.js";
import "./style.css";

const root = document.getElementById("root");
if (!root) throw new LocalizedError("appStartFailed");
createRoot(root).render(<StrictMode><App /></StrictMode>);
