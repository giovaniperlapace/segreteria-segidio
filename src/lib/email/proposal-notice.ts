export function proposalNotice(name: string, title: string, startsAt: string, url: string) {
  const date = new Date(startsAt).toLocaleDateString("it-IT", {
    dateStyle: "long", timeZone: "Europe/Rome",
  });
  return {
    subject: `Proposta di invito per «${title}» del ${date}`,
    body: `Ciao ${name},

Ecco il link dove troverai i tuoi contatti da invitare per l’evento «${title}» del ${date}.

Apri le proposte di invito
${url}

Ti chiediamo di accedere al sito con il tuo account e di esaminare i nominativi proposti. Per ciascuno puoi scegliere se approvarlo o escluderlo. Al termine, conferma le tue scelte.
Con il tasto modifica, laddove necessario, puoi aggiornare i dati del contatto.

Per le nuove proposte ti chiederei di mandare una mail con i nuovi nominativi da inserire.

Grazie per la collaborazione e a presto,
La Segreteria`,
  };
}
