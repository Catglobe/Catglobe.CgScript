export function loadMonaco(locale = document.documentElement.lang) {
  const language = locale.trim().toLowerCase().split(/[-_]/, 1)[0];
  const url = new URL("./monaco-editor.js", import.meta.url);
  if (language === "da" || language === "vi") url.searchParams.set("locale", language);
  return import(url.href);
}
