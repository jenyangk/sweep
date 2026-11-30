import "./app.css";
import { render } from "@solidjs/web";
import { App } from "./app.tsx";

const root = document.getElementById("root")!;
root.replaceChildren();
render(() => <App />, root);
