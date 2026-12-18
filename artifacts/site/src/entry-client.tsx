import { hydrateRoot } from "react-dom/client";
import { Router } from "wouter";
import { App } from "./App";
import type { PageData } from "./routes";

const dataElement = document.getElementById("__DATA__");
const page = JSON.parse(dataElement?.textContent ?? "null") as PageData;
const root = document.getElementById("root");

if (root && page) {
  hydrateRoot(
    root,
    <Router>
      <App page={page} />
    </Router>,
  );
}
