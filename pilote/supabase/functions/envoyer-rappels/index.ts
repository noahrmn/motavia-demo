// Motavia · fonction d'envoi des rappels d'entretien par e-mail (via Brevo, offre gratuite 300 e-mails/jour).
// Secrets à définir dans Supabase > Edge Functions > Secrets :
//   BREVO_API_KEY       clé API Brevo (SMTP & API > Clés API)
//   EXPEDITEUR_EMAIL    adresse d'expédition validée dans Brevo (Expéditeurs)
// SUPABASE_URL et SUPABASE_ANON_KEY sont fournis automatiquement par Supabase.
//
// Sécurité : la fonction agit avec la connexion du garage (ses droits). Elle n'écrit qu'aux clients
// de ce garage qui ont donné leur accord, à l'adresse enregistrée dans leur fiche.

import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erreur: "Méthode non autorisée" }, 405);

  const cle = Deno.env.get("BREVO_API_KEY");
  const expediteur = Deno.env.get("EXPEDITEUR_EMAIL");
  if (!cle || !expediteur) return json({ erreur: "Envoi d'e-mails non configuré (secrets BREVO_API_KEY et EXPEDITEUR_EMAIL)." }, 503);

  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ erreur: "Connexion requise" }, 401);

  let corps: { garage_id?: string; envois?: { client_id: string; moto_id?: string; sujet: string; texte: string }[] };
  try { corps = await req.json(); } catch { return json({ erreur: "Requête invalide" }, 400); }
  const envois = (corps.envois ?? []).slice(0, 200);

  const { data: g } = await sb.from("garages").select("id, nom, email").eq("id", corps.garage_id).maybeSingle();
  if (!g) return json({ erreur: "Garage introuvable ou accès refusé" }, 403);

  const resultats: { client_id: string; ok: boolean; erreur?: string }[] = [];
  for (const e of envois) {
    const { data: c } = await sb.from("clients").select("id, nom, email, consentement_rappels")
      .eq("id", e.client_id).eq("garage_id", g.id).maybeSingle();
    if (!c || !c.email || !c.consentement_rappels) {
      resultats.push({ client_id: e.client_id, ok: false, erreur: "Pas d'e-mail ou pas d'accord du client" });
      continue;
    }
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": cle, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: g.nom, email: expediteur },
        to: [{ email: c.email, name: c.nom }],
        ...(g.email ? { replyTo: { email: g.email, name: g.nom } } : {}),
        subject: String(e.sujet).slice(0, 200),
        textContent: String(e.texte).slice(0, 5000),
      }),
    });
    const ok = r.ok;
    const erreur = ok ? null : (await r.text()).slice(0, 300);
    await sb.from("rappels").insert({ garage_id: g.id, client_id: c.id, moto_id: e.moto_id ?? null, canal: "email", statut: ok ? "envoye" : "echec", erreur });
    resultats.push({ client_id: c.id, ok, ...(erreur ? { erreur } : {}) });
  }
  return json({ resultats });
});
