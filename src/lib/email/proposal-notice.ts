export function proposalNotice(name: string, manager: string, title: string, startsAt: string, url: string) {
  const date = new Date(startsAt).toLocaleDateString("it-IT", {
    dateStyle: "long", timeZone: "Europe/Rome",
  });
  return {
    subject: `Proposta di invito per «${title}» del ${date}`,
    body: `Ciao ${name},

${manager} ti ha inviato una proposta di invito per l’evento «${title}» del ${date}.

Ti chiediamo di accedere al sito con il tuo account e di esaminare i nominativi proposti. Per ciascuno puoi scegliere se approvarlo o escluderlo. Al termine, conferma le tue scelte.

Apri le proposte di invito
${url}

Grazie per la collaborazione e a presto,
La Segreteria`,
  };
}
