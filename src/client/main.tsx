import { render } from "preact";
import { App } from "./app";
import { store } from "./store";
import "./style.css";

render(<App />, document.getElementById("app")!);
if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js").catch((error: Error) => store.showToast(error.message, "error"));
}
