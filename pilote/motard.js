/* Motavia · espace motard (accès par lien privé, sans compte). */
(function () {
  "use strict";
  var db = window.MotaviaDB, M = window.MV, esc = M.esc, eur = M.eur;
  var root = document.getElementById("root");
  var token = new URLSearchParams(location.search).get("t") || "";
  var D = null;

  var toastT;
  function toast(msg, err) {
    var t = document.getElementById("toast"); t.textContent = msg; t.className = "toast" + (err ? " err" : ""); t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 4500);
  }
  function chip(txt, cls) { return '<span class="chip ' + (cls || "") + '"><i class="dot"></i>' + esc(txt) + "</span>"; }
  function moto(id) { return D.motos.filter(function (m) { return m.id === id; })[0]; }

  function modal(title, inner, submit, onSubmit) {
    var d = document.createElement("dialog"); d.className = "modal";
    d.innerHTML = '<form novalidate><div class="mh"><h2>' + esc(title) + '</h2><button class="btn ghost sm" type="button" data-x aria-label="Fermer">✕</button></div><div class="mc"><div class="fields">' + inner +
      '</div><div class="merr" hidden></div></div><div class="mf"><button class="btn" type="button" data-x>Annuler</button><button class="btn primary" type="submit">' + esc(submit) + "</button></div></form>";
    document.body.appendChild(d); d.showModal();
    d.addEventListener("close", function () { d.remove(); });
    d.querySelectorAll("[data-x]").forEach(function (b) { b.onclick = function () { d.close(); }; });
    var f = d.querySelector("form"), err = d.querySelector(".merr");
    f.onsubmit = async function (e) {
      e.preventDefault(); err.hidden = true; var b = f.querySelector("[type=submit]"); b.disabled = true;
      try { await onSubmit(f.elements); d.close(); await charger(); }
      catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; }
    };
    var first = f.querySelector("input,select,textarea"); if (first) first.focus();
  }
  function motoSelect(sel) {
    return '<div class="full"><label for="mMoto">Moto</label><select id="mMoto" name="moto">' + D.motos.map(function (m) { return '<option value="' + m.id + '"' + (m.id === sel ? " selected" : "") + ">" + esc(M.motoLabel(m)) + "</option>"; }).join("") + "</select></div>";
  }

  function render() {
    var g = D.garage, c = D.client;
    M.appliquerCouleur(g.couleur);
    document.title = "Mon carnet moto · " + g.nom;
    var devis = D.documents.filter(function (d) { return d.type === "devis" && d.statut === "envoye"; });
    var alertes = devis.map(function (d) {
      return '<section class="card stack"><div class="row between"><h2>Devis ' + esc(d.numero) + " à valider</h2>" + chip("En attente de votre réponse", "warn") + "</div>" +
        '<div class="small muted">' + M.dateFr(d.date) + (d.moto_libelle ? " · " + esc(d.moto_libelle) : "") + "</div>" +
        '<div class="list">' + d.lignes.map(function (l) { return '<div class="item"><div class="grow">' + esc(l.libelle) + (Number(l.qte) !== 1 ? ' <span class="muted">x ' + l.qte + "</span>" : "") + '</div><div class="num">' + eur(l.qte * l.pu_ht * (1 + d.taux_tva / 100)) + " TTC</div></div>"; }).join("") + "</div>" +
        '<div class="row between"><div><span class="muted">Total</span> <b class="num" style="font-size:1.2rem">' + eur(d.total_ttc) + ' TTC</b></div><div class="row"><button class="btn" data-a="voir" data-id="' + d.id + '" type="button">Voir le devis</button><button class="btn" data-a="refuser" data-id="' + d.id + '" type="button">Refuser</button><button class="btn primary" data-a="accepter" data-id="' + d.id + '" type="button">Accepter le devis</button></div></div></section>';
    }).join("");
    var travaux = D.travaux.map(function (t) {
      var m = moto(t.moto_id);
      return '<section class="card"><div class="row between"><h2>' + esc(M.motoNom(m)) + " à l'atelier</h2>" + chip(M.ETAPES[t.etape], t.etape === 3 ? "ok" : "info") + '</div><div class="muted" style="margin-top:4px">' + esc(t.titre) + "</div>" +
        '<div class="steps" aria-hidden="true">' + M.ETAPES.map(function (e, i) { return '<div class="' + (i <= t.etape ? "on" : "") + '"></div>'; }).join("") + '</div><div class="steps-l">' + M.ETAPES.map(function (e) { return "<span>" + e + "</span>"; }).join("") + "</div>" +
        (t.etape === 3 ? '<p style="margin:10px 0 0"><b>Votre moto est prête.</b> ' + (g.telephone ? 'Appelez le garage au <a href="tel:' + esc(g.telephone.replace(/[^\d+]/g, "")) + '">' + esc(g.telephone) + "</a> pour convenir du retrait." : "") + "</p>" : "") + "</section>";
    }).join("");
    var rdv = D.rdv.map(function (r) {
      var m = moto(r.moto_id);
      return '<div class="item"><div class="grow"><div class="t">' + (r.debut ? M.dateFr(r.debut, true) + " à " + M.heure(r.debut) : "Demande pour le " + M.dateFr(r.date_souhaitee)) + '</div><div class="small muted">' + esc(M.motoNom(m)) + (r.motif ? " · " + esc(r.motif) : "") + "</div></div>" + (r.statut === "demande" ? chip("En attente du garage", "warn") : chip("Confirmé", "ok")) + "</div>";
    }).join("");
    var motos = D.motos.map(function (m) {
      var hist = m.interventions.map(function (h) {
        return '<div class="tl ' + h.preuve + '"><div class="pin"></div><div><div class="head"><b>' + esc(h.titre) + '</b><span class="proof ' + h.preuve + '">' + M.PREUVE[h.preuve] + '</span></div><div class="small muted">' + M.dateFr(h.date) + (h.km ? " · " + M.km(h.km) : "") + (h.montant_ttc != null ? " · " + eur(h.montant_ttc) : "") + "</div></div><div></div></div>";
      }).join("") || '<div class="empty">Aucun entretien enregistré pour l\'instant.</div>';
      var proch = [m.prochain_entretien ? M.dateFr(m.prochain_entretien) : "", m.prochain_entretien_km ? M.km(m.prochain_entretien_km) : ""].filter(Boolean).join(" ou ");
      return '<section class="card stack"><div class="row between"><div><h2>' + esc(M.motoNom(m)) + (m.annee ? " (" + m.annee + ")" : "") + '</h2><div class="small muted">' + esc(m.plaque || "") + "</div></div></div>" +
        '<div class="row" style="gap:22px"><div><div class="eyebrow">Compteur</div><div class="odo">' + M.km(m.km) + '</div></div><div><div class="eyebrow">Prochain entretien</div><div style="font-weight:700;margin-top:6px">' + (proch || "À définir avec le garage") + "</div></div></div>" +
        '<div class="row"><button class="btn sm" data-a="km" data-id="' + m.id + '" type="button">Mettre à jour le kilométrage</button><button class="btn sm" data-a="entretien" data-id="' + m.id + '" type="button">Ajouter un entretien fait ailleurs</button></div>' +
        '<h3>Historique</h3><div class="timeline">' + hist + "</div></section>";
    }).join("") || '<section class="card muted">Aucune moto enregistrée. Le garage l\'ajoutera lors de votre prochaine visite.</section>';
    var docs = D.documents.filter(function (d) { return !(d.type === "devis" && d.statut === "envoye"); });
    var docList = docs.length ? '<section class="card"><h2 style="margin-bottom:10px">Mes devis et factures</h2><div class="list">' + docs.map(function (d) {
      return '<div class="item"><div class="grow"><b>' + (d.type === "facture" ? "Facture " : "Devis ") + esc(d.numero) + '</b><div class="small muted">' + M.dateFr(d.date) + " · " + eur(d.total_ttc) + " TTC</div></div>" + chip(M.STATUT_DOC[d.statut] || d.statut, d.statut === "payee" || d.statut === "accepte" ? "ok" : "") + '<button class="btn sm" data-a="voir" data-id="' + d.id + '" type="button">Voir</button></div>';
    }).join("") + "</div></section>" : "";
    var adr = [g.adresse, [g.code_postal, g.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    root.innerHTML = '<div class="top">' + (g.logo ? '<img src="' + esc(g.logo) + '" alt="">' : "") + '<div class="grow"><div class="small muted">Votre carnet d\'entretien chez</div><h1 style="font-size:1.35rem">' + esc(g.nom) + "</h1></div></div>" +
      '<div class="stack"><div class="row between"><h2 style="font-size:1.3rem">Bonjour ' + esc(String(c.nom).split(/\s+/)[0]) + '</h2><button class="btn primary" data-a="rdv" type="button"' + (D.motos.length ? "" : " disabled") + ">Demander un rendez-vous</button></div>" +
      alertes + travaux + (rdv ? '<section class="card"><h2 style="margin-bottom:10px">Mes rendez-vous</h2><div class="list">' + rdv + "</div></section>" : "") + motos + docList +
      '<section class="card stack tight"><h2>' + esc(g.nom) + "</h2>" + (adr ? "<div>" + esc(adr) + "</div>" : "") +
      '<div class="row">' + (g.telephone ? '<a class="btn" href="tel:' + esc(g.telephone.replace(/[^\d+]/g, "")) + '">Appeler ' + esc(g.telephone) + "</a>" : "") + (g.email ? '<a class="btn" href="mailto:' + esc(g.email) + '">Écrire au garage</a>' : "") + (g.site_web ? '<a class="btn" href="' + esc(/^https?:/.test(g.site_web) ? g.site_web : "https://" + g.site_web) + '" target="_blank" rel="noopener">Site web</a>' : "") + "</div>" +
      (g.horaires ? '<div class="small muted" style="white-space:pre-line">' + esc(g.horaires) + "</div>" : "") + "</section></div>" +
      '<p class="foot">Ce lien est personnel : ne le partagez pas. Vos informations sont gérées par ' + esc(g.nom) + ", qui peut les modifier ou les supprimer à votre demande.<br>Propulsé par Motavia</p>";
  }

  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-a]"); if (!el || el.closest("dialog") || !D) return;
    var a = el.getAttribute("data-a"), id = el.getAttribute("data-id");
    if (a === "voir") {
      var d = D.documents.filter(function (x) { return x.id === id; })[0];
      var dlg = document.createElement("dialog"); dlg.className = "modal"; dlg.style.width = "min(900px, calc(100vw - 24px))";
      dlg.innerHTML = '<div class="mbody"><div class="mh"><h2>' + (d.type === "facture" ? "Facture " : "Devis ") + esc(d.numero) + '</h2><button class="btn ghost sm" data-x type="button" aria-label="Fermer">✕</button></div><div class="mc"><div class="doc-preview">' + M.docHTML(Object.assign({ client_nom: D.client.nom }, d), D.garage) + '</div></div><div class="mf"><button class="btn primary" type="button" data-p>Imprimer / PDF</button><button class="btn" data-x type="button">Fermer</button></div></div>';
      document.body.appendChild(dlg); dlg.showModal(); dlg.addEventListener("close", function () { dlg.remove(); });
      dlg.querySelectorAll("[data-x]").forEach(function (b) { b.onclick = function () { dlg.close(); }; });
      dlg.querySelector("[data-p]").onclick = function () { M.imprimer(M.docHTML(Object.assign({ client_nom: D.client.nom }, d), D.garage)); };
    } else if (a === "accepter" || a === "refuser") {
      var ok = a === "accepter";
      if (!confirm(ok ? "Accepter ce devis ? Le garage est prévenu et planifie l'intervention." : "Refuser ce devis ?")) return;
      db.rpc("motard_repondre_devis", { p_token: token, p_document: id, p_accepte: ok }).then(function (r) {
        toast(r ? (ok ? "Devis accepté. Le garage va vous recontacter." : "Devis refusé. Le garage est prévenu.") : "Ce devis n'est plus en attente.", !r); return charger();
      }, function (e) { toast(e.message, true); });
    } else if (a === "rdv") {
      modal("Demander un rendez-vous", motoSelect(D.motos[0] && D.motos[0].id) +
        '<div><label for="mDate">Date souhaitée</label><input id="mDate" name="date" type="date" min="' + M.iso() + '" value="' + M.addDays(M.iso(), 2) + '" required></div><div></div>' +
        '<div class="full"><label for="mMotif">Motif</label><textarea id="mMotif" name="motif" placeholder="Révision, pneus, bruit au freinage…" maxlength="300"></textarea><div class="hint">Le garage vous confirme l\'heure par téléphone, SMS ou e-mail.</div></div>',
        "Envoyer la demande", async function (f) {
          if (!f.date.value) throw new Error("Choisissez une date.");
          await db.rpc("motard_demander_rdv", { p_token: token, p_moto: f.moto.value, p_date: f.date.value, p_motif: f.motif.value.trim() });
          toast("Demande envoyée au garage.");
        });
    } else if (a === "km") {
      var m = moto(id);
      modal("Kilométrage de la " + M.motoNom(m), '<div class="full"><label for="mKm">Kilométrage actuel</label><input id="mKm" name="km" type="number" min="' + (m.km + 1) + '" step="1" value="' + m.km + '" required></div>', "Enregistrer", async function (f) {
        var v = Number(f.km.value); if (!(v > m.km)) throw new Error("Le kilométrage doit être supérieur à " + M.km(m.km) + ".");
        await db.rpc("motard_maj_km", { p_token: token, p_moto: m.id, p_km: v }); toast("Kilométrage mis à jour.");
      });
    } else if (a === "entretien") {
      var m2 = moto(id);
      modal("Entretien fait ailleurs", '<input type="hidden" name="moto" value="' + m2.id + '"><div class="full"><label for="eT">Ce qui a été fait</label><input id="eT" name="titre" required placeholder="Changement des pneus"></div>' +
        '<div><label for="eD">Date</label><input id="eD" name="date" type="date" max="' + M.iso() + '" value="' + M.iso() + '"></div><div><label for="eK">Kilométrage</label><input id="eK" name="km" type="number" min="0"></div>' +
        '<div><label for="eM">Montant TTC (€)</label><input id="eM" name="montant" type="number" min="0" step="0.01"></div><div class="full hint">Il apparaîtra comme « Déclaré par le motard » dans votre historique.</div>', "Ajouter", async function (f) {
          if (!f.titre.value.trim()) throw new Error("Indiquez ce qui a été fait.");
          await db.rpc("motard_ajouter_entretien", { p_token: token, p_moto: f.moto.value, p_date: f.date.value || M.iso(), p_km: f.km.value ? Number(f.km.value) : null, p_titre: f.titre.value.trim(), p_montant: f.montant.value ? Number(f.montant.value) : null });
          toast("Entretien ajouté à votre historique.");
        });
    }
  });

  async function charger() {
    D = await db.rpc("motard_dossier", { p_token: token });
    if (!D) { root.innerHTML = '<div class="loading center">Ce lien n\'est pas valide ou a expiré.<br>Demandez un nouveau lien à votre garage.</div>'; return; }
    render();
  }
  if (!/^[0-9a-f-]{36}$/i.test(token)) root.innerHTML = '<div class="loading center">Lien incomplet. Ouvrez le lien complet reçu de votre garage.</div>';
  else charger().catch(function (e) { root.innerHTML = '<div class="loading center">' + esc(e.message) + "</div>"; });
  window.addEventListener("focus", function () { if (D && !document.querySelector("dialog[open]")) charger().catch(function () {}); });
})();
