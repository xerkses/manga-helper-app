// Appens tre utseenden. Färger och form för varje står i skin-<id>.css.
// Valet läses också i <head> i index.html, så att fel utseende inte hinner blinka förbi.
import { $, el } from "./dom.js";

const SKINS = { black: "Bläck", bokhylla: "Bokhylla", veckotidning: "Veckotidning" };

function wear(id) {
  document.documentElement.dataset.skin = id;
  // Färgen runt appen, vid telefonens klocka
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.body).backgroundColor;
}
export function showSkins() {
  const current = document.documentElement.dataset.skin;
  $("skins").append(...Object.entries(SKINS).map(([id, name]) => {
    const choice = el("input", { type: "radio", name: "skin", value: id, checked: id === current });
    choice.onchange = () => {
      wear(id);
      try { localStorage.setItem("skin", id); } catch {}
    };
    return el("label", { className: "skin " + id }, choice, name);
  }));
  wear(current);
}
