// Va aparte y antes del estilo para que la página no parpadee al abrir.
try {
  const t = localStorage.getItem("tema");
  if (t === "claro" || t === "oscuro") document.documentElement.dataset.tema = t;
} catch {}
