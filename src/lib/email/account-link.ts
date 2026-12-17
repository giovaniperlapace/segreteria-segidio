import { sendTransactionalEmail } from "./postmark";

export function sendAccountLink(to: string, url: string, recovery: boolean) {
  const title = recovery ? "Reimposta la password" : "Attiva il tuo account";
  const message = recovery
    ? "Hai richiesto di cambiare la password della Segreteria. Il link è valido per un’ora."
    : "Il tuo accesso alla Segreteria è stato autorizzato. Entro 24 ore scegli una password oppure accedi con l’account Google associato a questo indirizzo. Se scegli Google, userai sempre Google per entrare.";
  const notice = "Il link è personale e si può usare una sola volta. Se non ti aspettavi questa email, ignorala.";
  return sendTransactionalEmail({
    to,
    subject: `Segreteria Segidio – ${title}`,
    text: [title, message, url, notice].join("\n\n"),
    html: `<div style="font:16px/1.6 Arial,sans-serif;color:#172033">
      <h1 style="font-size:22px">Segreteria Segidio</h1><p>${message}</p>
      <p><a href="${url.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}" style="display:inline-block;background:#1b3272;color:#fff;padding:12px 18px;border-radius:8px">${title}</a></p>
      <p style="font-size:14px">${notice}</p></div>`,
  });
}
