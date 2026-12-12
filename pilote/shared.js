/* Motavia · outils partagés entre l'espace garage et l'espace motard. */
(function () {
  "use strict";
  var M = {};
  M.esc = function (s) { return s == null ? "" : String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  M.eur = function (n) { return (Number(n) || 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }); };
  M.km = function (n) { return n == null || n === "" ? "" : Number(n).toLocaleString("fr-FR") + " km"; };
  M.round2 = function (n) { return Math.round((Number(n) || 0) * 100) / 100; };
  M.iso = function (d) { d = d || new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  M.parseDay = function (s) { var p = String(s).slice(0, 10).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); };
  M.addDays = function (s, n) { var d = M.parseDay(s); d.setDate(d.getDate() + n); return M.iso(d); };
  M.addMonths = function (s, n) { var d = M.parseDay(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return M.iso(d); };
  M.dateFr = function (s, long) {
    if (!s) return "";
    var d = String(s).length > 10 ? new Date(s) : M.parseDay(s);
    return d.toLocaleDateString("fr-FR", long ? { weekday: "long", day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" });
  };
  M.heure = function (ts) { var d = new Date(ts); return d.getHours() + "h" + String(d.getMinutes()).padStart(2, "0"); };
  M.motoLabel = function (m) { return m ? [m.marque, m.modele].filter(Boolean).join(" ") + (m.plaque ? " · " + m.plaque : "") : ""; };
  M.motoNom = function (m) { return m ? [m.marque, m.modele].filter(Boolean).join(" ") : "moto"; };
  M.PREUVE = { v: "Validé par un garage", f: "Facture jointe", d: "Déclaré par le motard" };
  M.ETAPES = ["Reçue", "En cours", "Pièce commandée", "Prête"];
  M.STATUT_DOC = { brouillon: "Brouillon", envoye: "Envoyé", accepte: "Accepté", refuse: "Refusé", atelier: "À l'atelier", facture: "Facturé", emise: "À payer", payee: "Payée" };

  M.totaux = function (lignes, taux) {
    var ht = M.round2((lignes || []).reduce(function (s, l) { return s + (Number(l.qte) || 0) * (Number(l.pu_ht) || 0); }, 0));
    var tva = M.round2(ht * (Number(taux) || 0) / 100);
    return { ht: ht, tva: tva, ttc: M.round2(ht + tva) };
  };

  M.remplir = function (modele, v) {
    return String(modele || "").replace(/\{(\w+)\}/g, function (all, k) { return v[k] != null && v[k] !== "" ? v[k] : ""; });
  };

  M.contraste = function (hex) {
    var h = String(hex || "#D7262E").replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&");
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? "#141312" : "#FFFFFF";
  };
  M.appliquerCouleur = function (hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return;
    var s = document.documentElement.style;
    s.setProperty("--accent", hex); s.setProperty("--on-accent", M.contraste(hex));
  };

  /* Devis ou facture au format A4, pour l'impression ou l'enregistrement en PDF. */
  M.docHTML = function (d, g) {
    var fact = d.type === "facture";
    var adr = [g.adresse, [g.code_postal, g.ville].filter(Boolean).join(" ")].filter(Boolean);
    var lignes = (d.lignes || []).map(function (l) {
      return "<tr><td>" + M.esc(l.libelle) + '</td><td class="r">' + (Number(l.qte) || 0).toLocaleString("fr-FR") + '</td><td class="r">' + M.eur(l.pu_ht) + '</td><td class="r">' + M.eur((Number(l.qte) || 0) * (Number(l.pu_ht) || 0)) + "</td></tr>";
    }).join("");
    var legal = [g.raison_sociale || g.nom, g.forme_juridique, g.siret ? "SIRET " + g.siret : "", g.rcs, g.tva_intra ? "TVA " + g.tva_intra : ""].filter(Boolean).join(" · ");
    var fin = fact ? "" : '<p class="pd-note">Devis valable ' + (g.validite_devis_jours || 30) + " jours, jusqu'au " + M.dateFr(M.addDays(d.date, Number(g.validite_devis_jours) || 30)) + ".</p>";
    var sign = fact ? "" : '<div class="pd-sign"><div>Bon pour accord, date et signature du client</div></div>';
    return '<article class="pdoc">' +
      '<header class="pd-head"><div class="pd-garage">' + (g.logo ? '<img src="' + M.esc(g.logo) + '" alt="">' : "") +
      "<div><b>" + M.esc(g.nom) + "</b>" + adr.map(function (x) { return "<div>" + M.esc(x) + "</div>"; }).join("") +
      (g.telephone ? "<div>" + M.esc(g.telephone) + "</div>" : "") + (g.email ? "<div>" + M.esc(g.email) + "</div>" : "") + "</div></div>" +
      '<div class="pd-titre"><div class="pd-type">' + (fact ? "Facture" : "Devis") + '</div><div class="pd-num">' + M.esc(d.numero || "(numéro attribué à l'enregistrement)") + "</div><div>Date : " + M.dateFr(d.date) + "</div></div></header>" +
      '<section class="pd-client"><div class="pd-lbl">' + (fact ? "Facturé à" : "Client") + "</div><b>" + M.esc(d.client_nom) + "</b>" +
      (d.client_adresse ? "<div>" + M.esc(d.client_adresse).replace(/\n/g, "<br>") + "</div>" : "") +
      (d.moto_libelle ? '<div class="pd-moto">Véhicule : ' + M.esc(d.moto_libelle) + "</div>" : "") + "</section>" +
      '<table class="pd-table"><thead><tr><th>Désignation</th><th class="r">Qté</th><th class="r">PU HT</th><th class="r">Total HT</th></tr></thead><tbody>' + (lignes || '<tr><td colspan="4">Aucune ligne</td></tr>') + "</tbody></table>" +
      '<div class="pd-totaux"><div><span>Total HT</span><span>' + M.eur(d.total_ht) + "</span></div><div><span>TVA " + String(d.taux_tva).replace(".", ",") + " %</span><span>" + M.eur(d.total_tva) + '</span></div><div class="pd-ttc"><span>Total TTC</span><span>' + M.eur(d.total_ttc) + "</span></div></div>" +
      (d.notes ? '<p class="pd-note">' + M.esc(d.notes).replace(/\n/g, "<br>") + "</p>" : "") + fin +
      '<p class="pd-note">' + M.esc(fact ? g.conditions_paiement : g.mentions_devis) + "</p>" +
      (fact ? '<p class="pd-note">' + M.esc(g.mentions_facture) + "</p>" : "") + sign +
      '<footer class="pd-foot">' + M.esc(legal) + "</footer></article>";
  };

  M.imprimer = function (html) {
    var box = document.getElementById("print");
    if (!box) { box = document.createElement("div"); box.id = "print"; document.body.appendChild(box); }
    box.innerHTML = html;
    var imgs = box.querySelectorAll("img"), n = imgs.length, go = function () { window.print(); };
    if (!n) return setTimeout(go, 50);
    var done = 0; imgs.forEach(function (i) { if (i.complete) { if (++done === n) setTimeout(go, 50); } else i.onload = i.onerror = function () { if (++done === n) go(); }; });
  };

  window.MV = M;
})();
