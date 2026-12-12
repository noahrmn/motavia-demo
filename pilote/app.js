/* Motavia · espace garage (version pilote). */
(function () {
  "use strict";
  var db = window.MotaviaDB, M = window.MV, esc = M.esc, eur = M.eur;
  var TABLES = ["prestations", "clients", "motos", "documents", "interventions", "rdv", "travaux", "rappels"];
  var S = { user: null, g: null, isAdmin: false, D: {}, route: "tableau", day: M.iso(), client: null, q: "", rdv: null, docTab: "devis", reg: "identite", edit: null, sel: {}, busy: false };
  TABLES.forEach(function (t) { S.D[t] = []; });
  var root = document.getElementById("root");

  /* ================= Outils ================= */
  var toastT;
  function toast(msg, isErr) {
    var t = document.getElementById("toast"); t.textContent = msg; t.className = "toast" + (isErr ? " err" : ""); t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, isErr ? 7000 : 4200);
  }
  async function act(fn) { try { return await fn(); } catch (e) { console.error(e); toast(e.message || String(e), true); } }
  function byId(t, id) { return id ? S.D[t].filter(function (r) { return r.id === id; })[0] : null; }
  var cl = function (id) { return byId("clients", id); }, mo = function (id) { return byId("motos", id); };
  function opt(v, label, sel) { return '<option value="' + esc(v) + '"' + (v === sel ? " selected" : "") + ">" + esc(label) + "</option>"; }
  function clientsTries() { return S.D.clients.slice().sort(function (a, b) { return a.nom.localeCompare(b.nom, "fr"); }); }
  function motosDe(cid) { return S.D.motos.filter(function (m) { return m.client_id === cid; }); }
  function prestations() { return S.D.prestations.filter(function (p) { return p.actif; }).sort(function (a, b) { return (a.ordre - b.ordre) || a.libelle.localeCompare(b.libelle, "fr"); }); }
  function prenom(c) { return c ? String(c.nom).trim().split(/\s+/)[0] : ""; }
  function lienMotard(c) { return new URL("motard.html", location.href).href.split("#")[0] + "?t=" + c.token; }
  function mailto(email, sujet, texte) { return "mailto:" + encodeURIComponent(email || "") + "?subject=" + encodeURIComponent(sujet || "") + "&body=" + encodeURIComponent(texte || ""); }
  function smsto(tel, texte) { return "sms:" + String(tel || "").replace(/[^\d+]/g, "") + "?&body=" + encodeURIComponent(texte || ""); }
  function telLink(tel) { return tel ? '<a href="tel:' + esc(String(tel).replace(/[^\d+]/g, "")) + '">' + esc(tel) + "</a>" : ""; }
  function head(title, sub, right) { return '<div class="page-head"><div><h1>' + title + "</h1>" + (sub ? "<p>" + sub + "</p>" : "") + '</div><div class="row">' + (right || "") + "</div></div>"; }
  function chip(txt, cls) { return '<span class="chip ' + (cls || "") + '"><i class="dot"></i>' + esc(txt) + "</span>"; }
  function statutRdv(s) { return chip({ demande: "Demande", confirme: "Confirmé", arrive: "Arrivé", termine: "Terminé", annule: "Annulé" }[s], s === "arrive" ? "ok" : s === "demande" ? "warn" : s === "annule" ? "danger" : ""); }
  function statutDoc(s) { return chip(M.STATUT_DOC[s] || s, { accepte: "ok", payee: "ok", envoye: "info", emise: "warn", refuse: "danger", atelier: "info" }[s] || ""); }
  function download(name, content, type) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type: type || "application/json" }));
    a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ================= Données ================= */
  async function loadAll() {
    var gid = null;
    if (S.isAdmin) { try { gid = localStorage.getItem("motavia-admin-garage"); } catch (e) {} }
    if (!gid) {
      var m = await db.list("garage_membres", { user_id: S.user.id });
      if (!m.length) { S.g = null; return; }
      gid = m[0].garage_id;
    }
    var res = await Promise.all([db.list("garages", { id: gid })].concat(TABLES.map(function (t) { return db.list(t, { garage_id: gid }); })));
    if (!res[0].length) { S.g = null; return; }
    S.g = res[0][0];
    TABLES.forEach(function (t, i) { S.D[t] = res[i + 1]; });
    M.appliquerCouleur(S.g.couleur);
  }
  async function add(t, row) { row.garage_id = S.g.id; var r = await db.insert(t, row); S.D[t].push(r); return r; }
  async function upd(t, id, patch) {
    var r = await db.update(t, id, patch);
    var i = S.D[t].findIndex(function (x) { return x.id === id; }); if (i >= 0) S.D[t][i] = r; return r;
  }
  async function del(t, id) { await db.remove(t, id); await loadAll(); }
  async function saveGarage(patch) { S.g = await db.update("garages", S.g.id, patch); M.appliquerCouleur(S.g.couleur); }

  /* ================= Fenêtres ================= */
  function dialog(html, cls) {
    var d = document.createElement("dialog"); d.className = "modal " + (cls || ""); d.innerHTML = html;
    document.body.appendChild(d); d.addEventListener("close", function () { setTimeout(function () { d.remove(); }, 0); });
    d.showModal(); return d;
  }
  function fieldHTML(f, vals) {
    var id = "f_" + f.n, v = vals[f.n], req = f.req ? " required" : "", full = f.full || f.t === "textarea" || f.t === "check" || f.t === "info" ? " full" : "";
    var lab = f.l ? '<label for="' + id + '">' + esc(f.l) + (f.req ? " *" : "") + "</label>" : "";
    var hint = f.hint ? '<div class="hint">' + f.hint + "</div>" : "";
    var inner;
    if (f.t === "info") return '<div class="full small muted">' + f.html + "</div>";
    if (f.t === "check") inner = '<label class="check"><input type="checkbox" id="' + id + '" name="' + f.n + '"' + (v ? " checked" : "") + "><span>" + esc(f.l) + "</span></label>" + hint;
    else if (f.t === "select") {
      var opts = typeof f.opts === "function" ? f.opts(vals) : f.opts;
      inner = lab + '<select id="' + id + '" name="' + f.n + '"' + req + ">" + opts.map(function (o) { return opt(o[0], o[1], v == null ? "" : String(v)); }).join("") + "</select>" + hint;
    } else if (f.t === "textarea") inner = lab + '<textarea id="' + id + '" name="' + f.n + '"' + req + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : "") + ">" + esc(v == null ? "" : v) + "</textarea>" + hint;
    else inner = lab + '<input id="' + id + '" name="' + f.n + '" type="' + (f.t || "text") + '"' + req + (f.min != null ? ' min="' + f.min + '"' : "") + (f.max != null ? ' max="' + f.max + '"' : "") +
      (f.step ? ' step="' + f.step + '"' : "") + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : "") + (f.ac ? ' autocomplete="' + f.ac + '"' : "") + ' value="' + esc(v == null ? "" : v) + '">' + hint;
    return '<div class="fld' + full + '" data-f="' + f.n + '">' + inner + "</div>";
  }
  function readForm(form, fields) {
    var v = {};
    fields.forEach(function (f) {
      if (f.t === "info") return;
      var el = form.elements[f.n]; if (!el) return;
      if (f.t === "check") v[f.n] = el.checked;
      else if (f.t === "number") v[f.n] = el.value === "" ? null : Number(el.value);
      else { var s = el.value.trim(); v[f.n] = s === "" ? null : s; }
    });
    return v;
  }
  /* Formulaire générique dans une fenêtre. Renvoie une promesse (valeurs ou null). */
  function form(o) {
    return new Promise(function (resolve) {
      var vals = Object.assign({}, o.values || {});
      o.fields.forEach(function (f) { if (vals[f.n] === undefined && f.v !== undefined) vals[f.n] = f.v; });
      var d = dialog('<form novalidate><div class="mh"><h2>' + esc(o.title) + '</h2><button class="btn ghost sm" type="button" data-x aria-label="Fermer">✕</button></div><div class="mc">' +
        (o.intro ? '<p class="muted" style="margin:0 0 14px">' + o.intro + "</p>" : "") + '<div class="fields">' + o.fields.map(function (f) { return fieldHTML(f, vals); }).join("") + '</div><div class="merr" hidden></div></div>' +
        '<div class="mf">' + (o.danger ? '<button class="btn danger" type="button" data-danger style="margin-right:auto">' + esc(o.danger.label) + "</button>" : "") +
        '<button class="btn" type="button" data-x>Annuler</button><button class="btn primary" type="submit">' + esc(o.submit || "Enregistrer") + "</button></div></form>");
      var f = d.querySelector("form"), errBox = d.querySelector(".merr"), done = false;
      function finish(v) { if (done) return; done = true; d.close(); resolve(v); }
      d.querySelectorAll("[data-x]").forEach(function (b) { b.onclick = function () { finish(null); }; });
      d.addEventListener("cancel", function (e) { e.preventDefault(); finish(null); });
      if (o.danger) d.querySelector("[data-danger]").onclick = async function () { if (await o.danger.run()) finish(null); };
      f.addEventListener("change", async function (e) {
        var name = e.target.name, fd = o.fields.filter(function (x) { return x.n === name; })[0];
        Object.assign(vals, readForm(f, o.fields));
        if (fd && fd.addNew && e.target.value === "__new") {
          var nid = await fd.addNew(vals); vals[name] = nid || "";
        }
        o.fields.forEach(function (x) {
          if (x.t === "select" && (typeof x.opts === "function" || x.n === name)) {
            var box = f.querySelector('[data-f="' + x.n + '"]'); var tmp = document.createElement("div"); tmp.innerHTML = fieldHTML(x, vals); box.replaceWith(tmp.firstChild);
          }
        });
        if (o.onChange) o.onChange(vals, f);
      });
      f.addEventListener("submit", async function (e) {
        e.preventDefault(); errBox.hidden = true;
        var v = readForm(f, o.fields);
        var missing = o.fields.filter(function (x) { return x.req && (v[x.n] == null || v[x.n] === "" || v[x.n] === "__new"); });
        if (missing.length) { errBox.textContent = "À remplir : " + missing.map(function (x) { return x.l; }).join(", ") + "."; errBox.hidden = false; return; }
        var btn = f.querySelector('[type="submit"]'); btn.disabled = true;
        try { if (o.onSubmit) await o.onSubmit(v); finish(v); }
        catch (err) { console.error(err); errBox.textContent = err.message || String(err); errBox.hidden = false; btn.disabled = false; }
      });
      var first = f.querySelector("input:not([type=checkbox]),select,textarea"); if (first && !o.noFocus) first.focus();
    });
  }
  function confirmer(title, text, ok, danger) {
    return new Promise(function (resolve) {
      var d = dialog('<div class="mbody"><div class="mh"><h2>' + esc(title) + '</h2></div><div class="mc"><p style="margin:0">' + text + '</p></div><div class="mf"><button class="btn" type="button" data-n>Annuler</button><button class="btn ' + (danger ? "danger" : "primary") + '" type="button" data-y>' + esc(ok || "Confirmer") + "</button></div></div>");
      var r = false; d.querySelector("[data-n]").onclick = function () { d.close(); }; d.querySelector("[data-y]").onclick = function () { r = true; d.close(); };
      d.addEventListener("close", function () { resolve(r); });
    });
  }
  function infoModal(title, html, buttons, wide) {
    var d = dialog('<div class="mbody"><div class="mh"><h2>' + esc(title) + '</h2><button class="btn ghost sm" type="button" data-x aria-label="Fermer">✕</button></div><div class="mc">' + html + '</div><div class="mf">' + (buttons || "") + '<button class="btn" type="button" data-x>Fermer</button></div></div>');
    if (wide) d.style.width = "min(900px, calc(100vw - 24px))";
    d.querySelectorAll("[data-x]").forEach(function (b) { b.onclick = function () { d.close(); }; });
    return d;
  }
  /* Message au client : e-mail, SMS ou copie (avec journal optionnel). */
  function contacter(c, sujet, texte, titre, onSend) {
    var d = infoModal(titre || "Prévenir " + c.nom,
      '<div class="stack tight"><div class="small muted">' + [c.email ? "E-mail : " + esc(c.email) : "Pas d'e-mail enregistré", c.telephone ? "Téléphone : " + esc(c.telephone) : "Pas de téléphone enregistré"].join(" · ") + "</div>" +
      '<label for="ctTxt">Message (modifiable)</label><textarea id="ctTxt" style="min-height:190px">' + esc(texte) + "</textarea></div>",
      '<button class="btn" type="button" data-copy>Copier</button>' + (c.telephone ? '<a class="btn" data-k="sms" href="#">SMS</a>' : "") + '<a class="btn primary" data-k="email" href="#">E-mail</a>');
    var ta = d.querySelector("#ctTxt");
    d.querySelectorAll("[data-k]").forEach(function (a) {
      a.onclick = function () {
        a.href = a.getAttribute("data-k") === "sms" ? smsto(c.telephone, ta.value) : mailto(c.email, sujet, ta.value);
        if (onSend) onSend(a.getAttribute("data-k"));
        setTimeout(function () { d.close(); }, 300);
      };
    });
    d.querySelector("[data-copy]").onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).then(function () { toast("Message copié."); }, function () { ta.select(); document.execCommand("copy"); toast("Message copié."); });
    };
  }
  function apercu(doc) {
    infoModal((doc.type === "facture" ? "Facture " : "Devis ") + (doc.numero || ""), '<div class="doc-preview">' + M.docHTML(doc, S.g) + "</div>",
      '<button class="btn primary" type="button" id="btnPrint">Imprimer / PDF</button>', true);
    document.getElementById("btnPrint").onclick = function () { M.imprimer(M.docHTML(doc, S.g)); };
  }

  /* ================= Formulaires métier ================= */
  var CHAMPS_CLIENT = [
    { n: "nom", l: "Prénom et nom", req: true, ph: "Julien Marchand", hint: "Le prénom sert à personnaliser les messages.", ac: "off" },
    { n: "telephone", l: "Téléphone", t: "tel", ph: "06 12 34 56 78" },
    { n: "email", l: "E-mail", t: "email", ph: "client@exemple.fr" },
    { n: "adresse", l: "Adresse (pour les factures)", t: "textarea", ph: "12 rue des Arts\n34500 Béziers" },
    { n: "consentement_rappels", l: "Le client accepte de recevoir des rappels d'entretien par e-mail ou SMS", t: "check", hint: "Obligatoire pour l'envoi automatique des rappels. Demandez-le à l'oral et cochez." },
    { n: "notes", l: "Notes internes", t: "textarea", ph: "Préférences, remarques…" }
  ];
  async function formClient(c) {
    var r = null;
    await form({ title: c ? "Modifier le client" : "Nouveau client", fields: CHAMPS_CLIENT, values: c || {},
      danger: c ? { label: "Supprimer", run: async function () { return supprimerClient(c); } } : null,
      onSubmit: async function (v) {
        if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) throw new Error("L'e-mail ne semble pas valide.");
        r = c ? await upd("clients", c.id, v) : await add("clients", v);
      } });
    if (r) { toast(c ? "Client mis à jour." : "Client ajouté."); render(); }
    return r;
  }
  async function supprimerClient(c) {
    if (!await confirmer("Supprimer " + c.nom + " ?", "Ses motos, leur historique, ses rendez-vous et ses travaux seront supprimés. Les factures déjà émises sont conservées (obligation légale).", "Supprimer définitivement", true)) return false;
    return !!(await act(async function () { await del("clients", c.id); S.client = null; toast("Client supprimé."); render(); return true; }));
  }
  function champsMoto() {
    return [
      { n: "marque", l: "Marque", req: true, ph: "Yamaha" }, { n: "modele", l: "Modèle", ph: "MT-07" },
      { n: "annee", l: "Année", t: "number", min: 1950, max: 2100, ph: "2021" }, { n: "plaque", l: "Immatriculation", ph: "GH-482-TS" },
      { n: "km", l: "Kilométrage actuel", t: "number", min: 0, step: 1 }, { n: "vin", l: "N° de série (VIN)", ph: "Facultatif" },
      { n: "prochain_entretien", l: "Prochain entretien (date)", t: "date", hint: "Sert aux rappels. Rempli automatiquement après chaque intervention." },
      { n: "prochain_entretien_km", l: "Prochain entretien (km)", t: "number", min: 0, step: 1 }
    ];
  }
  async function formMoto(cid, m) {
    var r = null;
    await form({ title: m ? "Modifier la moto" : "Ajouter une moto", fields: champsMoto(), values: m || { km: 0 },
      danger: m ? { label: "Supprimer", run: async function () {
        if (!await confirmer("Supprimer cette moto ?", "Son historique d'entretien sera supprimé.", "Supprimer", true)) return false;
        return !!(await act(async function () { await del("motos", m.id); toast("Moto supprimée."); render(); return true; })); } } : null,
      onSubmit: async function (v) {
        v.km = v.km || 0; v.plaque = v.plaque ? v.plaque.toUpperCase() : null;
        r = m ? await upd("motos", m.id, v) : await add("motos", Object.assign({ client_id: cid }, v));
      } });
    if (r) { toast(m ? "Moto mise à jour." : "Moto ajoutée."); render(); }
    return r;
  }
  function selClient(extra) {
    return Object.assign({ n: "client_id", l: "Client", t: "select", req: true,
      opts: function () { return [["", "Choisir un client…"]].concat(clientsTries().map(function (c) { return [c.id, c.nom + (c.telephone ? " · " + c.telephone : "")]; }), [["__new", "+ Nouveau client…"]]); },
      addNew: async function () { var c = await formClient(); return c ? c.id : ""; } }, extra || {});
  }
  function selMoto(extra) {
    return Object.assign({ n: "moto_id", l: "Moto", t: "select",
      opts: function (v) { return [["", v.client_id ? "Choisir une moto…" : "Choisissez d'abord le client"]].concat(motosDe(v.client_id).map(function (m) { return [m.id, M.motoLabel(m)]; }), v.client_id ? [["__new", "+ Ajouter une moto…"]] : []); },
      addNew: async function (v) { if (!v.client_id) return ""; var m = await formMoto(v.client_id); return m ? m.id : ""; } }, extra || {});
  }
  async function formIntervention(m, it) {
    var g = S.g, r = null;
    await form({ title: (it ? "Modifier l'intervention" : "Enregistrer une intervention") + " · " + M.motoNom(m), values: it || { date: M.iso(), km: m.km, preuve: "v", maj: true },
      fields: [
        { n: "titre", l: "Intervention", req: true, ph: "Vidange et filtre à huile", full: true },
        { n: "date", l: "Date", t: "date", req: true }, { n: "km", l: "Kilométrage", t: "number", min: 0 },
        { n: "montant_ttc", l: "Montant TTC (€)", t: "number", min: 0, step: "0.01" },
        { n: "preuve", l: "Niveau de preuve", t: "select", opts: [["v", M.PREUVE.v], ["f", M.PREUVE.f], ["d", M.PREUVE.d]] },
        { n: "details", l: "Détails (pièces, remarques)", t: "textarea" }
      ].concat(it ? [] : [{ n: "maj", l: "Programmer le prochain entretien dans " + g.rappel_delai_mois + " mois", t: "check" }]),
      danger: it ? { label: "Supprimer", run: async function () {
        if (!await confirmer("Supprimer cette intervention ?", "Elle disparaîtra de l'historique de la moto.", "Supprimer", true)) return false;
        return !!(await act(async function () { await del("interventions", it.id); render(); return true; })); } } : null,
      onSubmit: async function (v) {
        var maj = v.maj; delete v.maj;
        r = it ? await upd("interventions", it.id, v) : await add("interventions", Object.assign({ moto_id: m.id }, v));
        var patch = {};
        if (v.km && v.km > m.km) patch.km = v.km;
        if (maj) patch.prochain_entretien = M.addMonths(v.date, g.rappel_delai_mois);
        if (Object.keys(patch).length) await upd("motos", m.id, patch);
      } });
    if (r) { toast("Historique de la moto mis à jour."); render(); }
  }
  function dureeOpts() { return [[30, "30 min"], [60, "1 h"], [90, "1 h 30"], [120, "2 h"], [180, "3 h"], [240, "4 h"], [480, "Journée"]].map(function (x) { return [String(x[0]), x[1]]; }); }
  function posteOpts() { var o = []; for (var i = 1; i <= S.g.postes; i++) o.push([String(i), "Poste " + i]); return o; }
  async function formRdv(r, preset) {
    var vals = r ? { client_id: r.client_id, moto_id: r.moto_id || "", date: r.debut ? M.iso(new Date(r.debut)) : (r.date_souhaitee || S.day), heure: r.debut ? String(new Date(r.debut).getHours()).padStart(2, "0") + ":" + String(new Date(r.debut).getMinutes()).padStart(2, "0") : "09:00",
      duree_min: String(r.duree_min), poste: String(r.poste || 1), motif: r.motif, statut: r.statut === "demande" ? "confirme" : r.statut }
      : Object.assign({ date: S.day, heure: "09:00", duree_min: "60", poste: "1", statut: "confirme" }, preset || {});
    var res = null;
    await form({ title: r ? (r.statut === "demande" ? "Planifier la demande" : "Modifier le rendez-vous") : "Nouveau rendez-vous", values: vals,
      intro: r && r.statut === "demande" ? "Demande du motard pour le " + M.dateFr(r.date_souhaitee) + (r.message ? " : « " + esc(r.message) + " »" : "") + ". Choisissez l'heure et le poste." : "",
      fields: [selClient(), selMoto(), { n: "date", l: "Date", t: "date", req: true }, { n: "heure", l: "Heure", t: "time", req: true, step: 900 },
        { n: "duree_min", l: "Durée", t: "select", opts: dureeOpts() }, { n: "poste", l: "Poste", t: "select", opts: posteOpts() },
        { n: "motif", l: "Motif", full: true, ph: "Vidange, bruit au freinage…" },
        { n: "statut", l: "Statut", t: "select", opts: [["confirme", "Confirmé"], ["arrive", "Arrivé"], ["termine", "Terminé"], ["annule", "Annulé"]] }],
      onSubmit: async function (v) {
        var p = v.date.split("-"), h = v.heure.split(":");
        var row = { client_id: v.client_id, moto_id: v.moto_id || null, debut: new Date(+p[0], +p[1] - 1, +p[2], +h[0], +h[1]).toISOString(), duree_min: Number(v.duree_min), poste: Number(v.poste), motif: v.motif, statut: v.statut };
        res = r ? await upd("rdv", r.id, row) : await add("rdv", row);
      } });
    if (res) {
      S.day = M.iso(new Date(res.debut)); S.rdv = res.id;
      toast(r && r.statut === "demande" ? "Demande planifiée. Pensez à prévenir le client." : "Rendez-vous enregistré.");
      if (S.route !== "agenda") go("agenda"); else render();
      if (r && r.statut === "demande") prevenirRdv(res);
    }
  }
  function prevenirRdv(r) {
    var c = cl(r.client_id), m = mo(r.moto_id), g = S.g;
    contacter(c, "Votre rendez-vous chez " + g.nom,
      "Bonjour " + prenom(c) + ",\n\nVotre rendez-vous " + (m ? "pour votre " + M.motoNom(m) + " " : "") + "est confirmé le " + M.dateFr(r.debut, true) + " à " + M.heure(r.debut) + ".\n" +
      (g.adresse ? "Adresse : " + [g.adresse, g.code_postal, g.ville].filter(Boolean).join(" ") + "\n" : "") + "\nÀ bientôt,\n" + g.nom + (g.telephone ? "\n" + g.telephone : ""), "Confirmer le rendez-vous à " + c.nom);
  }
  async function formTravail(preset) {
    var res = null;
    await form({ title: "Nouvelle moto à l'atelier", values: preset || {}, fields: [selClient(), selMoto(), { n: "titre", l: "Travaux à faire", req: true, full: true, ph: "Révision 30 000 km" }],
      onSubmit: async function (v) { res = await add("travaux", { client_id: v.client_id, moto_id: v.moto_id || null, titre: v.titre, etape: 0 }); } });
    if (res) { toast("Moto ajoutée à l'atelier."); go("atelier"); }
  }
  async function arriveeRdv(r) {
    await upd("rdv", r.id, { statut: "arrive" });
    if (!S.D.travaux.some(function (t) { return !t.termine && t.client_id === r.client_id && t.moto_id === r.moto_id; }))
      await add("travaux", { client_id: r.client_id, moto_id: r.moto_id, titre: r.motif || "Intervention", etape: 0 });
    toast("Moto accueillie : elle apparaît dans l'atelier.");
  }

  /* ================= Devis et factures ================= */
  function ligneVide() { return { libelle: "", qte: 1, pu_ht: 0 }; }
  function nouveauDevis(preset) {
    S.edit = Object.assign({ type: "devis", date: M.iso(), client_id: "", moto_id: "", lignes: [ligneVide()], taux_tva: S.g.taux_tva, notes: "" }, preset || {});
    go("editeur");
  }
  function modifierDoc(d) {
    S.edit = { id: d.id, type: d.type, date: d.date, client_id: d.client_id || "", moto_id: d.moto_id || "", lignes: JSON.parse(JSON.stringify(d.lignes || [])), taux_tva: d.taux_tva, notes: d.notes || "", devis_id: d.devis_id, numero: d.numero };
    go("editeur");
  }
  function nouvelleFacture(o) {
    o = o || {};
    var tr = o.travail, dv = o.devis || (tr && byId("documents", tr.devis_id));
    var cid = (dv && dv.client_id) || (tr && tr.client_id) || o.client_id || "", mid = (dv && dv.moto_id) || (tr && tr.moto_id) || o.moto_id || "";
    var m = mo(mid);
    S.edit = { type: "facture", date: M.iso(), client_id: cid, moto_id: mid, lignes: dv ? JSON.parse(JSON.stringify(dv.lignes)) : [ligneVide()],
      taux_tva: dv ? dv.taux_tva : S.g.taux_tva, notes: "", devis_id: dv ? dv.id : null, travail_id: tr ? tr.id : null,
      hist: true, majent: true, km: m ? m.km : "", titre: tr ? tr.titre : "" };
    go("editeur");
  }
  function docRow(e, statut) {
    var c = cl(e.client_id), m = mo(e.moto_id);
    var lignes = e.lignes.filter(function (l) { return String(l.libelle).trim(); }).map(function (l) { return { libelle: String(l.libelle).trim(), qte: Number(l.qte) || 0, pu_ht: M.round2(l.pu_ht) }; });
    if (!c) throw new Error("Choisissez le client.");
    if (!lignes.length) throw new Error("Ajoutez au moins une ligne avec une désignation.");
    var t = M.totaux(lignes, e.taux_tva), km = e.type === "facture" && e.km ? Number(e.km) : (m ? m.km : null);
    var row = { type: e.type, date: e.date, client_id: c.id, moto_id: m ? m.id : null, client_nom: c.nom, client_adresse: c.adresse || null,
      moto_libelle: m ? M.motoLabel(m) + (m.annee ? " (" + m.annee + ")" : "") + (km ? " · " + M.km(km) : "") : null,
      lignes: lignes, taux_tva: Number(e.taux_tva) || 0, total_ht: t.ht, total_tva: t.tva, total_ttc: t.ttc, notes: e.notes || null, statut: statut, devis_id: e.devis_id || null };
    if (statut === "envoye") row.envoye_le = new Date().toISOString();
    return row;
  }
  async function enregistrerDoc(statut) {
    var e = S.edit, row = docRow(e, statut);
    return e.id ? await upd("documents", e.id, row) : await add("documents", row);
  }
  function texteDevis(d) {
    var c = cl(d.client_id), g = S.g;
    return "Bonjour " + prenom(c) + ",\n\nVoici votre devis " + d.numero + (d.moto_libelle ? " pour votre " + d.moto_libelle.split(" · ")[0] : "") + " : " + eur(d.total_ttc) + " TTC.\n" +
      "Vous pouvez le consulter et l'accepter en ligne : " + lienMotard(c) + "\n\nUne question ? Appelez-nous" + (g.telephone ? " au " + g.telephone : "") + ".\n\n" + g.nom;
  }
  function envoyerDevis(d) {
    var c = cl(d.client_id); if (!c) return toast("Ce client n'existe plus.", true);
    contacter(c, "Votre devis " + d.numero + " · " + S.g.nom, texteDevis(d), "Envoyer le devis à " + c.nom);
  }
  function envoyerFacture(d) {
    var c = cl(d.client_id); if (!c) return toast("Ce client n'existe plus.", true);
    contacter(c, "Votre facture " + d.numero + " · " + S.g.nom, "Bonjour " + prenom(c) + ",\n\nVotre facture " + d.numero + " d'un montant de " + eur(d.total_ttc) + " TTC est disponible dans votre espace :\n" + lienMotard(c) + "\n\nMerci pour votre confiance,\n" + S.g.nom, "Envoyer la facture à " + c.nom);
  }
  async function emettreFacture() {
    var e = S.edit, row = docRow(e, "emise");
    if (!await confirmer("Émettre la facture ?", "Elle recevra un numéro définitif et ne pourra plus être modifiée ni supprimée. Total : <b>" + eur(row.total_ttc) + " TTC</b>.", "Émettre la facture")) return;
    var f = await add("documents", row);
    if (e.devis_id) await act(function () { return upd("documents", e.devis_id, { statut: "facture" }); });
    if (e.travail_id) await act(function () { return upd("travaux", e.travail_id, { termine: true, etape: 3 }); });
    var m = mo(e.moto_id);
    if (m && e.hist) {
      var titre = e.titre || f.lignes.map(function (l) { return l.libelle; }).join(", ").slice(0, 160);
      await add("interventions", { moto_id: m.id, date: f.date, km: e.km ? Number(e.km) : m.km, titre: titre, montant_ttc: f.total_ttc, preuve: "v", document_id: f.id });
      var patch = {};
      if (e.km && Number(e.km) > m.km) patch.km = Number(e.km);
      if (e.majent) patch.prochain_entretien = M.addMonths(f.date, S.g.rappel_delai_mois);
      if (Object.keys(patch).length) await upd("motos", m.id, patch);
    }
    var rv = S.D.rdv.filter(function (r) { return r.client_id === f.client_id && r.statut === "arrive"; });
    for (var i = 0; i < rv.length; i++) await upd("rdv", rv[i].id, { statut: "termine" });
    S.edit = null; S.docTab = "factures"; go("documents");
    toast("Facture " + f.numero + " émise" + (m && e.hist ? " et ajoutée à l'historique de la moto." : "."));
    apercu(f);
  }

  /* ================= Rappels ================= */
  function derniere(arr, champ) { return arr.slice().sort(function (a, b) { return a[champ] < b[champ] ? 1 : -1; })[0]; }
  function echeance(m) {
    var g = S.g, lim = M.addDays(M.iso(), g.rappel_avance_jours), date = m.prochain_entretien;
    if (!date) { var last = derniere(S.D.interventions.filter(function (i) { return i.moto_id === m.id; }), "date"); if (last) date = M.addMonths(last.date, g.rappel_delai_mois); }
    var parKm = !!(m.prochain_entretien_km && m.km >= m.prochain_entretien_km - 500);
    return { due: !!((date && date <= lim) || parKm), date: date, parKm: parKm };
  }
  function echeanceTexte(m, e) {
    if (e.parKm) return "à " + M.km(m.prochain_entretien_km);
    return (e.date < M.iso() ? "depuis le " : "le ") + M.dateFr(e.date);
  }
  function rappelsDus() {
    var mois = M.addDays(M.iso(), -30);
    return S.D.motos.map(function (m) {
      var e = echeance(m); if (!e.due) return null;
      var c = cl(m.client_id); if (!c) return null;
      var last = derniere(S.D.rappels.filter(function (r) { return r.moto_id === m.id && r.statut !== "echec"; }), "envoye_le");
      return { m: m, c: c, e: e, last: last, recent: !!(last && String(last.envoye_le).slice(0, 10) >= mois) };
    }).filter(Boolean).sort(function (a, b) { return a.recent - b.recent || String(a.e.date).localeCompare(String(b.e.date)); });
  }
  function messageRappel(x) {
    var g = S.g, v = { prenom: prenom(x.c), nom: x.c.nom, moto: M.motoNom(x.m), garage: g.nom, telephone: g.telephone || "", echeance: echeanceTexte(x.m, x.e), lien: lienMotard(x.c) };
    return { sujet: M.remplir(g.rappel_sujet, v), texte: M.remplir(g.rappel_texte, v) };
  }

  /* ================= Navigation ================= */
  var ICONS = {
    tableau: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    admin: '<path d="M12 3l8 4v5c0 5-3.4 8.5-8 9-4.6-.5-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>',
    agenda: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    clients: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.3c2.2.7 3.5 2.6 3.5 5.7"/>',
    documents: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
    atelier: '<path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.4 2.4-2.6-.6-.6-2.6z"/>',
    rappels: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21a2 2 0 0 0 4 0"/>',
    reglages: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'
  };
  var PAGES = [["tableau", "Accueil"], ["agenda", "Agenda"], ["clients", "Clients"], ["documents", "Devis"], ["atelier", "Atelier"], ["rappels", "Rappels"], ["reglages", "Réglages"]];
  function shell() {
    root.innerHTML = '<div class="app"><aside class="side"><div class="brand" id="brand"></div><nav class="nav" id="nav" aria-label="Navigation principale"></nav><div class="side-foot">' +
      (db.mode === "local" ? '<div class="mode-local hide-m"><b>Mode démo local</b><br>Les données restent sur cet appareil.</div>' : "") +
      '<a class="btn sm only-m" href="#reglages">Réglages</a><button class="btn sm" id="themeBtn" type="button"></button></div></aside><main id="view" tabindex="-1"></main></div>';
    document.getElementById("themeBtn").onclick = function () {
      var next = isDark() ? "light" : "dark"; document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("motavia-theme", next); } catch (e) {} paintTheme();
    };
    paintTheme();
  }
  function isDark() { return document.documentElement.getAttribute("data-theme") === "dark"; }
  function paintTheme() { var b = document.getElementById("themeBtn"); if (b) b.textContent = isDark() ? "Thème clair" : "Thème sombre"; }
  function pagesNav() {
    if (!S.g) return S.isAdmin ? [["admin", "Administration"]] : PAGES;
    return S.isAdmin ? PAGES.concat([["admin", "Administration"]]) : PAGES;
  }
  function nav() {
    var counts = {
      agenda: S.D.rdv.filter(function (r) { return r.statut === "demande"; }).length,
      documents: S.D.documents.filter(function (d) { return d.statut === "accepte"; }).length,
      atelier: S.D.travaux.filter(function (t) { return !t.termine; }).length,
      rappels: S.g ? rappelsDus().filter(function (x) { return !x.recent; }).length : 0
    };
    document.getElementById("nav").innerHTML = pagesNav().map(function (p) {
      var cur = S.route === p[0] || (S.route === "editeur" && p[0] === "documents") ? ' aria-current="page"' : "";
      var n = counts[p[0]] ? '<span class="badge-count">' + counts[p[0]] + "</span>" : "";
      return '<a href="#' + p[0] + '"' + cur + (p[0] === "reglages" ? ' class="nav-desk"' : "") + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[p[0]] + "</svg><span>" + p[1] + "</span>" + n + "</a>";
    }).join("");
    if (S.g) document.getElementById("brand").innerHTML = '<img src="' + esc(S.g.logo || "../assets/logo/motavia-symbole-rouge.svg") + '" alt=""><div style="min-width:0"><b>' + esc(S.g.nom) + '</b><div class="sub">avec Motavia</div></div>';
  }
  function render() {
    if (!S.g) { if (!S.isAdmin) return; S.route = "admin"; }
    var r = V[S.route] ? S.route : "tableau"; if (!S.g && r !== "admin") r = "admin";
    S.route = r;
    nav();
    document.getElementById("view").innerHTML = V[r]();
    if (V[r].after) V[r].after();
    if (r === "admin") admCharger();
    var pg = pagesNav().concat([["editeur", "Devis et factures"]]).filter(function (p) { return p[0] === r; })[0];
    document.title = (pg ? pg[1] : "Motavia") + (S.g ? " · " + S.g.nom : "");
  }
  function go(r) { if (location.hash.slice(1) === r) render(); else location.hash = r; }
  window.addEventListener("hashchange", function () {
    var r = location.hash.slice(1) || "tableau";
    if (!V[r] || (!S.g && r !== "admin")) return;
    if (S.route === "editeur" && r !== "editeur" && S.edit) S.edit = null;
    S.route = r; render(); window.scrollTo(0, 0);
  });

  /* ================= Vues ================= */
  var V = {};

  V.tableau = function () {
    var g = S.g, today = M.iso();
    var duJour = S.D.rdv.filter(function (r) { return r.debut && M.iso(new Date(r.debut)) === today && r.statut !== "annule"; }).sort(function (a, b) { return a.debut < b.debut ? -1 : 1; });
    var demandes = S.D.rdv.filter(function (r) { return r.statut === "demande"; });
    var envoyes = S.D.documents.filter(function (d) { return d.statut === "envoye"; });
    var acceptes = S.D.documents.filter(function (d) { return d.statut === "accepte"; });
    var impayees = S.D.documents.filter(function (d) { return d.statut === "emise"; });
    var enCours = S.D.travaux.filter(function (t) { return !t.termine; });
    var rap = rappelsDus().filter(function (x) { return !x.recent; });
    var setup = [
      ["Logo, téléphone et adresse du garage", !!(g.logo && g.telephone && g.adresse), "#reglages"],
      ["SIRET et mentions des factures", !!g.siret, "#reglages"],
      ["Vos prestations et tarifs vérifiés", !!g.prestations_ok, "#reglages"],
      ["Premier client et sa moto", S.D.motos.length > 0, "#clients"],
      ["Premier devis", S.D.documents.length > 0, "#documents"]
    ];
    var setupLeft = setup.filter(function (s) { return !s[1]; }).length;
    var setupCard = setupLeft ? '<section class="card"><div class="row between"><h2>Pour bien démarrer</h2><span class="chip">' + (setup.length - setupLeft) + " / " + setup.length + '</span></div><div class="list" style="margin-top:10px">' +
      setup.map(function (s) { return '<div class="item"><span class="chip ' + (s[1] ? "ok" : "") + '">' + (s[1] ? "Fait" : "À faire") + '</span><div class="grow">' + (s[1] ? esc(s[0]) : '<a href="' + s[2] + '"' + (s[2] === "#reglages" ? ' data-a="reg-tab" data-tab="' + (s[0].indexOf("SIRET") >= 0 ? "facturation" : s[0].indexOf("prestations") >= 0 ? "prestations" : "identite") + '"' : "") + ">" + esc(s[0]) + "</a>") + "</div></div>"; }).join("") + "</div></section>" : "";
    var rdvList = duJour.map(function (r) {
      var c = cl(r.client_id) || {}, m = mo(r.moto_id);
      return '<div class="item"><div class="time">' + M.heure(r.debut) + '</div><div class="grow"><div class="t">' + esc(c.nom) + '</div><div class="small muted">' + esc(M.motoNom(m)) + (r.motif ? " · " + esc(r.motif) : "") + "</div></div>" + statutRdv(r.statut) + "</div>";
    }).join("") || '<div class="empty">Aucun rendez-vous aujourd\'hui.</div>';
    var aTraiter = demandes.map(function (r) {
      var c = cl(r.client_id) || {};
      return '<div class="item"><div class="grow"><div class="t">' + esc(c.nom) + '</div><div class="small muted">Demande de rendez-vous pour le ' + M.dateFr(r.date_souhaitee) + (r.motif ? " · " + esc(r.motif) : "") + '</div></div><button class="btn sm primary" data-a="rdv-planifier" data-id="' + r.id + '" type="button">Planifier</button></div>';
    }).concat(acceptes.map(function (d) {
      return '<div class="item"><div class="grow"><div class="t">' + esc(d.client_nom) + '</div><div class="small muted">Devis ' + esc(d.numero) + " accepté · " + eur(d.total_ttc) + '</div></div><button class="btn sm primary" data-a="doc-atelier" data-id="' + d.id + '" type="button">Passer à l\'atelier</button></div>';
    })).join("") || '<div class="empty">Rien à traiter. Les demandes de rendez-vous et devis acceptés par vos clients arrivent ici.</div>';
    return head("Bonjour, " + esc(g.nom), M.dateFr(today, true).replace(/^./, function (x) { return x.toUpperCase(); }),
      '<button class="btn" data-a="rdv-new" type="button">Nouveau rendez-vous</button><button class="btn primary" data-a="devis-new" type="button">Nouveau devis</button>') +
      '<div class="stack">' + setupCard + '<div class="grid g4">' +
      '<a class="card kpi" href="#agenda"><div class="v">' + duJour.length + '</div><div class="l">Rendez-vous aujourd\'hui</div></a>' +
      '<a class="card kpi" href="#documents"><div class="v">' + envoyes.length + '</div><div class="l">Devis en attente du client</div></a>' +
      '<a class="card kpi" href="#atelier"><div class="v">' + enCours.length + '</div><div class="l">Motos à l\'atelier</div></a>' +
      '<a class="card kpi" href="#rappels"><div class="v">' + rap.length + '</div><div class="l">Rappels d\'entretien à envoyer</div></a></div>' +
      '<div class="grid g2"><section class="card"><div class="row between" style="margin-bottom:12px"><h2>Aujourd\'hui</h2><a class="small" href="#agenda">Voir l\'agenda</a></div><div class="list">' + rdvList + "</div></section>" +
      '<section class="card"><h2 style="margin-bottom:12px">À traiter</h2><div class="list">' + aTraiter + "</div>" +
      (impayees.length ? '<p class="small muted" style="margin:12px 0 0">' + impayees.length + " facture(s) en attente de paiement, " + eur(impayees.reduce(function (s, d) { return s + Number(d.total_ttc); }, 0)) + ' au total. <a href="#documents" data-a="doc-tab" data-tab="factures">Voir</a></p>' : "") +
      "</section></div></div>";
  };

  V.agenda = function () {
    var g = S.g, o = g.heure_ouverture, f = Math.max(g.heure_fermeture, o + 1), H = 56;
    var jour = S.D.rdv.filter(function (r) { return r.debut && M.iso(new Date(r.debut)) === S.day; });
    var hours = ""; for (var h = o; h < f; h++) hours += "<div>" + h + "h</div>";
    var cols = "";
    for (var p = 1; p <= g.postes; p++) {
      cols += '<div><div class="col-head">Poste ' + p + '</div><div class="col" style="height:' + (f - o) * H + 'px">' + jour.filter(function (r) { return (r.poste || 1) === p || (p === g.postes && r.poste > g.postes); }).map(function (r) {
        var d = new Date(r.debut), start = d.getHours() + d.getMinutes() / 60, top = Math.max(0, (start - o) * H), ht = Math.max(26, Math.min((f - o) * H - top, r.duree_min / 60 * H) - 4);
        var c = cl(r.client_id) || { nom: "?" };
        return '<button class="appt ' + r.statut + '" type="button" data-a="rdv-sel" data-id="' + r.id + '" aria-pressed="' + (S.rdv === r.id) + '" style="top:' + top + "px;height:" + ht + 'px"><b>' + M.heure(r.debut) + " " + esc(c.nom) + "</b><span>" + esc(r.motif || M.motoNom(mo(r.moto_id))) + "</span></button>";
      }).join("") + "</div></div>";
    }
    var sel = byId("rdv", S.rdv), det;
    if (sel && sel.debut) {
      var c = cl(sel.client_id) || {}, m = mo(sel.moto_id);
      det = '<section class="card stack"><div class="row between"><div><h2>' + esc(c.nom) + '</h2><div class="muted small">' + esc(M.motoLabel(m) || "Moto non précisée") + (m ? " · " + M.km(m.km) : "") + "</div></div>" + statutRdv(sel.statut) + "</div>" +
        "<div><b>" + M.dateFr(sel.debut, true) + "</b>, " + M.heure(sel.debut) + " · " + Math.round(sel.duree_min / 60 * 10) / 10 + " h · Poste " + sel.poste + (sel.motif ? '<div class="muted">' + esc(sel.motif) + "</div>" : "") + (c.telephone ? '<div class="small">' + telLink(c.telephone) + "</div>" : "") + "</div>" +
        '<div class="row">' + (sel.statut === "confirme" ? '<button class="btn primary" data-a="rdv-arrive" data-id="' + sel.id + '" type="button">Moto arrivée</button>' : "") +
        '<button class="btn" data-a="rdv-edit" data-id="' + sel.id + '" type="button">Modifier</button><button class="btn" data-a="rdv-prevenir" data-id="' + sel.id + '" type="button">Prévenir le client</button>' +
        '<button class="btn" data-a="devis-pour" data-c="' + sel.client_id + '" data-m="' + (sel.moto_id || "") + '" type="button">Créer un devis</button><button class="btn" data-a="voir-client" data-id="' + sel.client_id + '" type="button">Dossier</button>' +
        '<button class="btn danger" data-a="rdv-del" data-id="' + sel.id + '" type="button">Supprimer</button></div></section>';
    } else det = '<section class="card muted">Touchez un rendez-vous pour voir le détail et agir.</section>';
    var demandes = S.D.rdv.filter(function (r) { return r.statut === "demande"; }).sort(function (a, b) { return a.date_souhaitee < b.date_souhaitee ? -1 : 1; });
    var dem = demandes.length ? '<section class="card"><h2 style="margin-bottom:10px">Demandes de vos clients (' + demandes.length + ')</h2><div class="list">' + demandes.map(function (r) {
      var c = cl(r.client_id) || {};
      return '<div class="item"><div class="grow"><div class="t">' + esc(c.nom) + '</div><div class="small muted">Souhaité le ' + M.dateFr(r.date_souhaitee) + " · " + esc(M.motoNom(mo(r.moto_id))) + (r.motif ? " · " + esc(r.motif) : "") + '</div></div><button class="btn sm primary" data-a="rdv-planifier" data-id="' + r.id + '" type="button">Planifier</button><button class="btn sm" data-a="rdv-refuser" data-id="' + r.id + '" type="button">Refuser</button></div>';
    }).join("") + "</div></section>" : "";
    var isToday = S.day === M.iso();
    return head("Agenda", M.dateFr(S.day, true).replace(/^./, function (x) { return x.toUpperCase(); }) + " · " + jour.filter(function (r) { return r.statut !== "annule"; }).length + " rendez-vous",
      '<div class="daynav"><button class="btn sm" data-a="day" data-d="-1" type="button" aria-label="Jour précédent">‹</button><button class="btn sm" data-a="day" data-d="0" type="button"' + (isToday ? " disabled" : "") + '>Aujourd\'hui</button><button class="btn sm" data-a="day" data-d="1" type="button" aria-label="Jour suivant">›</button><input type="date" id="dayPick" value="' + S.day + '" aria-label="Choisir une date"></div><button class="btn primary" data-a="rdv-new" type="button">Nouveau rendez-vous</button>') +
      '<div class="stack">' + dem + '<div class="agenda-layout"><section class="card scroll-x"><div class="agenda" style="grid-template-columns:44px repeat(' + g.postes + ', minmax(110px, 1fr))"><div><div class="col-head">&nbsp;</div><div class="hours">' + hours + "</div></div>" + cols + "</div></section>" + det + "</div></div>";
  };
  V.agenda.after = function () { var p = document.getElementById("dayPick"); if (p) p.onchange = function () { if (p.value) { S.day = p.value; S.rdv = null; render(); } }; };

  V.clients = function () {
    var q = S.q.toLowerCase().trim();
    var list = clientsTries().filter(function (c) {
      if (!q) return true;
      var hay = [c.nom, c.telephone, c.email].concat(motosDe(c.id).map(function (m) { return M.motoLabel(m); })).join(" ").toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    if (!S.client || !cl(S.client)) S.client = list[0] ? list[0].id : null;
    var items = list.map(function (c) {
      var ms = motosDe(c.id);
      return '<button class="client-btn" type="button" data-a="client" data-id="' + c.id + '" aria-pressed="' + (S.client === c.id) + '"><div style="font-weight:700">' + esc(c.nom) + '</div><div class="small muted">' + (ms.length ? esc(ms.map(M.motoNom).join(", ")) : "Aucune moto") + "</div></button>";
    }).join("") || '<div class="empty" style="padding:10px">' + (S.D.clients.length ? "Aucun résultat." : "Aucun client pour l'instant.") + "</div>";
    var c = cl(S.client), det;
    if (!c) det = '<section class="card"><h2>Ajoutez votre premier client</h2><p class="muted">Nom, téléphone, e-mail, puis sa ou ses motos. L\'historique d\'entretien se construit à chaque intervention.</p><button class="btn primary" data-a="client-new" type="button">Nouveau client</button></section>';
    else {
      var motos = motosDe(c.id).map(function (m) {
        var hist = S.D.interventions.filter(function (i) { return i.moto_id === m.id; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.created_at < b.created_at ? 1 : -1); });
        var e = echeance(m);
        var tl = hist.map(function (h) {
          return '<div class="tl ' + h.preuve + '"><div class="pin"></div><div><div class="head"><b>' + esc(h.titre) + '</b><span class="proof ' + h.preuve + '">' + M.PREUVE[h.preuve] + '</span></div><div class="small muted">' + M.dateFr(h.date) + (h.km ? " · " + M.km(h.km) : "") + (h.montant_ttc != null ? " · " + eur(h.montant_ttc) : "") + (h.details ? " · " + esc(h.details) : "") + '</div></div><button class="btn sm ghost" type="button" data-a="inter-edit" data-id="' + h.id + '">Modifier</button></div>';
        }).join("") || '<div class="empty">Aucune intervention enregistrée.</div>';
        return '<div class="moto-card stack"><div class="row between"><div><h3>' + esc(M.motoNom(m)) + (m.annee ? " (" + m.annee + ")" : "") + '</h3><div class="small muted">' + esc(m.plaque || "Sans immatriculation") + (m.vin ? " · VIN " + esc(m.vin) : "") + '</div></div><button class="btn sm" data-a="moto-edit" data-id="' + m.id + '" type="button">Modifier</button></div>' +
          '<div class="row" style="gap:22px"><div><div class="eyebrow">Compteur</div><div class="odo">' + M.km(m.km) + '</div></div><div><div class="eyebrow">Prochain entretien</div><div style="font-weight:700;margin-top:6px">' + (e.date || m.prochain_entretien_km ? [e.date ? M.dateFr(e.date) : "", m.prochain_entretien_km ? M.km(m.prochain_entretien_km) : ""].filter(Boolean).join(" ou ") : "Non programmé") + "</div>" + (e.due ? chip("À relancer", "warn") : "") + "</div></div>" +
          '<div class="row"><button class="btn sm primary" data-a="inter-new" data-id="' + m.id + '" type="button">Enregistrer une intervention</button><button class="btn sm" data-a="devis-pour" data-c="' + c.id + '" data-m="' + m.id + '" type="button">Devis</button><button class="btn sm" data-a="rdv-pour" data-c="' + c.id + '" data-m="' + m.id + '" type="button">Rendez-vous</button><button class="btn sm" data-a="travail-pour" data-c="' + c.id + '" data-m="' + m.id + '" type="button">À l\'atelier</button></div>' +
          '<div class="timeline">' + tl + "</div></div>";
      }).join("");
      var docs = S.D.documents.filter(function (d) { return d.client_id === c.id; }).sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
      var docList = docs.length ? '<div><h3 style="margin-bottom:8px">Devis et factures</h3><div class="list">' + docs.map(function (d) {
        return '<div class="item"><div class="grow"><b class="num">' + esc(d.numero) + '</b> <span class="small muted">' + M.dateFr(d.date) + " · " + eur(d.total_ttc) + "</span></div>" + statutDoc(d.statut) + '<button class="btn sm" data-a="doc-voir" data-id="' + d.id + '" type="button">Voir</button></div>';
      }).join("") + "</div></div>" : "";
      det = '<section class="card stack"><div class="row between"><div><h2>' + esc(c.nom) + '</h2><div class="small muted">' + [telLink(c.telephone), c.email ? '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a>" : ""].filter(Boolean).join(" · ") + (c.adresse ? "<br>" + esc(c.adresse).replace(/\n/g, ", ") : "") + "</div></div>" +
        '<div class="row">' + (c.consentement_rappels ? chip("Rappels acceptés", "ok") : chip("Rappels non acceptés")) + '<button class="btn sm" data-a="client-edit" data-id="' + c.id + '" type="button">Modifier</button></div></div>' +
        (c.notes ? '<div class="small" style="background:var(--surface-2);border-radius:10px;padding:10px">' + esc(c.notes).replace(/\n/g, "<br>") + "</div>" : "") +
        '<div class="row"><button class="btn" data-a="lien-motard" data-id="' + c.id + '" type="button">Envoyer son espace Motavia</button><button class="btn" data-a="moto-new" data-id="' + c.id + '" type="button">Ajouter une moto</button><button class="btn ghost sm" data-a="client-export" data-id="' + c.id + '" type="button">Exporter ses données</button></div>' +
        (motos || '<div class="empty">Aucune moto. Ajoutez-en une pour suivre son historique.</div>') + docList + "</section>";
    }
    return head("Clients et dossiers moto", S.D.clients.length + " client(s) · " + S.D.motos.length + " moto(s)", '<button class="btn primary" data-a="client-new" type="button">Nouveau client</button>') +
      '<div class="clients"><section class="card stack tight" style="padding:12px"><input type="search" id="clientSearch" placeholder="Rechercher nom, plaque, téléphone…" value="' + esc(S.q) + '" aria-label="Rechercher un client"><div class="client-list" id="clientList">' + items + "</div></section>" + det + "</div>";
  };
  V.clients.after = function () {
    var s = document.getElementById("clientSearch"); if (!s) return;
    s.oninput = function () { S.q = s.value; var pos = s.selectionStart; render(); var n = document.getElementById("clientSearch"); n.focus(); n.setSelectionRange(pos, pos); };
  };

  V.documents = function () {
    var tab = S.docTab, list = S.D.documents.filter(function (d) { return d.type === (tab === "factures" ? "facture" : "devis"); }).sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
    var rows = list.map(function (d) {
      var acts = [];
      if (d.type === "devis") {
        if (d.statut === "brouillon") acts.push(["doc-edit", "Modifier"], ["doc-envoyer", "Envoyer", 1]);
        if (d.statut === "envoye") acts.push(["doc-accepte", "Accepté"], ["doc-refuse", "Refusé"], ["doc-envoyer", "Renvoyer"]);
        if (d.statut === "accepte") acts.push(["doc-atelier", "Passer à l'atelier", 1], ["doc-facturer", "Facturer"]);
        if (d.statut === "atelier") acts.push(["doc-facturer", "Facturer", 1]);
        if (d.statut === "refuse") acts.push(["doc-edit-copie", "Dupliquer"]);
      } else {
        if (d.statut === "emise") acts.push(["doc-payee", "Marquer payée", 1]);
        acts.push(["doc-envoyer-f", "Envoyer"]);
      }
      acts.push(["doc-voir", "Voir / imprimer"]);
      if (d.type === "devis" && ["brouillon", "refuse", "envoye"].indexOf(d.statut) >= 0) acts.push(["doc-del", "Supprimer"]);
      return '<tr><td class="num" style="white-space:nowrap"><b>' + esc(d.numero) + '</b><div class="small muted">' + M.dateFr(d.date) + "</div></td><td>" + esc(d.client_nom) + '<div class="small muted">' + esc((d.moto_libelle || "").split(" · ")[0]) + '</div></td><td class="num r">' + eur(d.total_ttc) + "</td><td>" + statutDoc(d.statut) + '</td><td><div class="row" style="gap:6px;justify-content:flex-end">' +
        acts.map(function (a) { return '<button class="btn sm' + (a[2] ? " primary" : a[0] === "doc-del" ? " danger" : "") + '" data-a="' + a[0] + '" data-id="' + d.id + '" type="button">' + a[1] + "</button>"; }).join("") + "</div></td></tr>";
    }).join("");
    var total = tab === "factures" ? '<p class="small muted" style="margin:10px 0 0">Ce mois-ci : ' + eur(list.filter(function (d) { return d.date.slice(0, 7) === M.iso().slice(0, 7); }).reduce(function (s, d) { return s + Number(d.total_ttc); }, 0)) + " TTC facturés.</p>" : "";
    return head("Devis et factures", "Le client consulte et accepte ses devis depuis son espace Motavia.",
      '<button class="btn" data-a="facture-new" type="button">Nouvelle facture</button><button class="btn primary" data-a="devis-new" type="button">Nouveau devis</button>') +
      '<div class="tabs" role="tablist"><button type="button" role="tab" data-a="doc-tab" data-tab="devis" aria-selected="' + (tab !== "factures") + '">Devis</button><button type="button" role="tab" data-a="doc-tab" data-tab="factures" aria-selected="' + (tab === "factures") + '">Factures</button></div>' +
      '<section class="card">' + (rows ? '<div class="scroll-x"><table class="doc-table"><thead><tr><th>N°</th><th>Client</th><th class="r">TTC</th><th>Statut</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" + total
        : '<div class="empty">' + (tab === "factures" ? "Aucune facture. Elles se créent depuis un devis accepté, l'atelier ou le bouton « Nouvelle facture »." : "Aucun devis pour l'instant.") + "</div>") + "</section>";
  };

  V.editeur = function () {
    var e = S.edit;
    if (!e) { setTimeout(function () { go("documents"); }, 0); return ""; }
    var fact = e.type === "facture";
    var cOpts = opt("", "Choisir un client…", e.client_id) + clientsTries().map(function (c) { return opt(c.id, c.nom + (c.telephone ? " · " + c.telephone : ""), e.client_id); }).join("") + opt("__new", "+ Nouveau client…");
    var mOpts = opt("", e.client_id ? "Sans moto" : "Choisissez d'abord le client", e.moto_id) + motosDe(e.client_id).map(function (m) { return opt(m.id, M.motoLabel(m), e.moto_id); }).join("") + (e.client_id ? opt("__new", "+ Ajouter une moto…") : "");
    var pOpts = '<option value="">Choisir dans vos prestations…</option>' + prestations().map(function (p) { return '<option value="' + p.id + '">' + esc(p.libelle) + " · " + eur(p.prix_ht) + " HT</option>"; }).join("") + '<option value="__mo">Main-d\'œuvre au taux horaire (' + eur(S.g.taux_horaire) + " HT/h)</option>";
    var lignes = e.lignes.map(function (l, i) {
      return '<div class="qline"><div><label for="lp' + i + '">Ligne ' + (i + 1) + '</label><select id="lp' + i + '" data-e="prest" data-i="' + i + '">' + pOpts + '</select><input data-e="libelle" data-i="' + i + '" value="' + esc(l.libelle) + '" placeholder="Désignation (ou texte libre)" style="margin-top:6px" aria-label="Désignation ligne ' + (i + 1) + '"></div>' +
        '<div><label for="lq' + i + '">Qté</label><input id="lq' + i + '" type="number" step="0.25" min="0" data-e="qte" data-i="' + i + '" value="' + l.qte + '"></div>' +
        '<div><label for="lu' + i + '">PU HT (€)</label><input id="lu' + i + '" type="number" step="0.01" min="0" data-e="pu" data-i="' + i + '" value="' + l.pu_ht + '"></div>' +
        '<div class="qtot"><div class="lbl">Total HT</div><div class="num" data-tot="' + i + '" style="padding:9px 0;text-align:right">' + eur((Number(l.qte) || 0) * (Number(l.pu_ht) || 0)) + "</div></div>" +
        '<button class="btn sm" type="button" data-a="ligne-del" data-i="' + i + '" aria-label="Supprimer la ligne ' + (i + 1) + '"' + (e.lignes.length < 2 ? " disabled" : "") + ">✕</button></div>";
    }).join("");
    var m = mo(e.moto_id);
    var extra = fact && m ? '<section class="card stack tight"><h2>Dossier de la moto</h2><label class="check"><input type="checkbox" data-e="hist"' + (e.hist ? " checked" : "") + "><span>Ajouter cette facture à l'historique de la " + esc(M.motoNom(m)) + " (validé par le garage)</span></label>" +
      '<div class="fields"><div><label for="edKm">Kilométrage relevé</label><input id="edKm" type="number" min="0" data-e="km" value="' + esc(e.km) + '"></div><div><label for="edTitre">Intitulé dans l\'historique</label><input id="edTitre" data-e="titre" value="' + esc(e.titre || "") + '" placeholder="Par défaut : les lignes de la facture"></div></div>' +
      '<label class="check"><input type="checkbox" data-e="majent"' + (e.majent ? " checked" : "") + "><span>Programmer le prochain entretien dans " + S.g.rappel_delai_mois + " mois (pour les rappels)</span></label></section>" : "";
    var btns = fact ? '<button class="btn" data-a="ed-apercu" type="button">Aperçu</button><button class="btn primary" data-a="ed-emettre" type="button">Émettre la facture</button>'
      : '<button class="btn" data-a="ed-apercu" type="button">Aperçu</button><button class="btn" data-a="ed-save" type="button">Enregistrer le brouillon</button><button class="btn primary" data-a="ed-envoyer" type="button">Enregistrer et envoyer</button>';
    return head(fact ? "Nouvelle facture" : (e.id ? "Devis " + esc(e.numero) : "Nouveau devis"), fact ? "Une fois émise, la facture est numérotée et ne peut plus être modifiée." : "Le devis reste modifiable tant qu'il est en brouillon.",
      '<button class="btn" data-a="ed-annuler" type="button">Annuler</button>') +
      '<div class="stack"><section class="card"><div class="fields"><div><label for="edC">Client *</label><select id="edC" data-e="client">' + cOpts + '</select></div><div><label for="edM">Moto</label><select id="edM" data-e="moto">' + mOpts + "</select></div>" +
      '<div><label for="edD">Date</label><input id="edD" type="date" data-e="date" value="' + e.date + '"></div><div><label for="edT">TVA (%)</label><input id="edT" type="number" step="0.1" min="0" data-e="tva" value="' + e.taux_tva + '"></div></div></section>' +
      '<section class="card"><h2 style="margin-bottom:6px">Lignes</h2>' + lignes + '<div class="row" style="margin-top:10px"><button class="btn sm" data-a="ligne-add" type="button">Ajouter une ligne</button></div>' +
      '<div class="totals" id="edTot" style="margin-top:14px"></div></section>' + extra +
      '<section class="card"><label for="edN">Remarques visibles sur le document</label><textarea id="edN" data-e="notes" placeholder="Ex. : pièces commandées sous 48 h, garantie…">' + esc(e.notes) + "</textarea></section>" +
      '<div class="row end">' + btns + "</div></div>";
  };
  function edTotaux() {
    var box = document.getElementById("edTot"); if (!box || !S.edit) return;
    var t = M.totaux(S.edit.lignes, S.edit.taux_tva);
    box.innerHTML = '<div><span class="muted">Total HT</span><span class="num">' + eur(t.ht) + '</span></div><div><span class="muted">TVA ' + String(S.edit.taux_tva).replace(".", ",") + ' %</span><span class="num">' + eur(t.tva) + '</span></div><div class="big"><span>Total TTC</span><span class="num">' + eur(t.ttc) + "</span></div>";
  }
  V.editeur.after = edTotaux;

  V.atelier = function () {
    var jobs = S.D.travaux.filter(function (t) { return !t.termine; });
    var lanes = M.ETAPES.map(function (et, i) {
      var cards = jobs.filter(function (j) { return j.etape === i; }).map(function (j) {
        var c = cl(j.client_id) || {}, m = mo(j.moto_id), dv = byId("documents", j.devis_id);
        return '<div class="job"><div><b>' + esc(c.nom) + '</b><div class="small muted">' + esc(M.motoLabel(m) || "Moto non précisée") + "</div></div><div>" + esc(j.titre) + (dv ? '<div class="small muted">Devis ' + esc(dv.numero) + " · " + eur(dv.total_ttc) + "</div>" : "") + "</div>" +
          '<div class="row" style="gap:6px">' + (i > 0 ? '<button class="btn sm" data-a="job-back" data-id="' + j.id + '" type="button" aria-label="Étape précédente">‹</button>' : "") +
          (i < 3 ? '<button class="btn sm grow" data-a="job-next" data-id="' + j.id + '" type="button">« ' + M.ETAPES[i + 1] + " »</button>" : '<button class="btn sm primary grow" data-a="job-facturer" data-id="' + j.id + '" type="button">Facturer et clôturer</button>') + "</div>" +
          '<div class="row" style="gap:6px"><button class="btn sm ghost" data-a="job-prevenir" data-id="' + j.id + '" type="button">Prévenir le client</button><button class="btn sm ghost danger" data-a="job-del" data-id="' + j.id + '" type="button">Retirer</button></div></div>';
      }).join("") || '<div class="small muted">Aucune moto</div>';
      return '<section class="lane" aria-label="' + et + '"><h3><span>' + et + "</span>" + chip(String(jobs.filter(function (j) { return j.etape === i; }).length)) + "</h3>" + cards + "</section>";
    }).join("");
    return head("Atelier", "Le client suit l'avancement dans son espace Motavia. Prévenez-le d'un clic.", '<button class="btn primary" data-a="travail-new" type="button">Ajouter une moto</button>') + '<div class="kanban">' + lanes + "</div>";
  };

  V.rappels = function () {
    var g = S.g, list = rappelsDus();
    var rows = list.map(function (x) {
      var ok = x.c.consentement_rappels && x.c.email, key = x.m.id;
      if (S.sel[key] === undefined) S.sel[key] = !!ok && !x.recent;
      return '<div class="item"><input type="checkbox" data-a="rap-sel" data-id="' + key + '"' + (ok ? "" : " disabled") + (ok && S.sel[key] ? " checked" : "") + ' aria-label="Sélectionner ' + esc(x.c.nom) + '">' +
        '<div class="grow"><div class="t">' + esc(x.c.nom) + " · " + esc(M.motoNom(x.m)) + '</div><div class="small muted">Entretien ' + echeanceTexte(x.m, x.e) + (x.last ? " · Relancé le " + M.dateFr(x.last.envoye_le) : "") +
        (!x.c.consentement_rappels ? " · Accord du client non enregistré" : !x.c.email ? " · Pas d'e-mail" : "") + "</div></div>" +
        (x.recent ? chip("Relancé", "ok") : "") + '<button class="btn sm" data-a="rap-manuel" data-id="' + key + '" type="button">Message…</button></div>';
    }).join("");
    var nSel = list.filter(function (x) { return S.sel[x.m.id] && x.c.consentement_rappels && x.c.email; }).length;
    var hist = S.D.rappels.slice().sort(function (a, b) { return a.envoye_le < b.envoye_le ? 1 : -1; }).slice(0, 8).map(function (r) {
      var c = cl(r.client_id) || {};
      return '<div class="item"><div class="grow">' + esc(c.nom || "Client supprimé") + ' <span class="small muted">· ' + M.dateFr(r.envoye_le) + " · " + ({ email: "E-mail automatique", "email-manuel": "E-mail", "sms-manuel": "SMS" }[r.canal] || r.canal) + "</span></div>" + (r.statut === "echec" ? chip("Échec", "danger") : chip("Envoyé", "ok")) + "</div>";
    }).join("");
    return head("Rappels d'entretien", "Motos dont l'entretien arrive dans les " + g.rappel_avance_jours + " jours ou est dépassé.", '<a class="btn" href="#reglages" data-a="reg-tab" data-tab="rappels">Modifier le message</a><button class="btn primary" data-a="rap-envoyer" type="button"' + (nSel ? "" : " disabled") + ">Envoyer " + nSel + " e-mail" + (nSel > 1 ? "s" : "") + "</button>") +
      '<div class="stack"><section class="card">' + (rows ? '<div class="list">' + rows + "</div>" : '<div class="empty">Aucun entretien à relancer pour l\'instant. Les échéances se calculent à partir de la date de prochain entretien de chaque moto, ou de la dernière intervention + ' + g.rappel_delai_mois + " mois.</div>") + "</section>" +
      '<p class="small muted" style="margin:0">L\'envoi automatique ne part qu\'aux clients qui ont accepté les rappels et ont un e-mail. Le bouton « Message… » prépare un e-mail ou un SMS depuis votre téléphone.</p>' +
      (hist ? '<section class="card"><h2 style="margin-bottom:10px">Derniers envois</h2><div class="list">' + hist + "</div></section>" : "") + "</div>";
  };

  V.reglages = function () {
    var g = S.g, t = S.reg, body = "";
    var TABS = [["identite", "Garage"], ["prestations", "Prestations et tarifs"], ["facturation", "Devis et factures"], ["rappels", "Rappels"], ["compte", "Compte et données"]];
    if (t === "identite") {
      body = '<form class="card stack" id="regForm" data-reg="identite"><div class="row" style="align-items:flex-start;gap:16px"><div class="logo-prev" id="logoPrev">' + (g.logo ? '<img src="' + esc(g.logo) + '" alt="Logo du garage">' : '<span class="small muted">Logo</span>') + "</div>" +
        '<div class="stack tight grow"><label for="logoIn">Logo du garage</label><input type="file" id="logoIn" accept="image/*"><div class="hint">PNG, JPG ou SVG. Il apparaît dans l\'application, sur les devis, les factures et l\'espace des clients.</div>' + (g.logo ? '<div><button class="btn sm ghost danger" type="button" data-a="logo-del">Retirer le logo</button></div>' : "") + "</div></div>" +
        '<div class="stack tight"><label for="couleur">Couleur principale</label><div class="row"><input type="color" id="couleur" name="couleur" value="' + esc(g.couleur) + '"><div class="swatches">' +
        ["#D7262E", "#E3611C", "#E0A100", "#1F7A3E", "#1C5FAF", "#4B2E83", "#141312"].map(function (c) { return '<button type="button" data-a="swatch" data-c="' + c + '" style="background:' + c + '" aria-label="Couleur ' + c + '"></button>'; }).join("") + "</div></div></div>" +
        '<div class="fields">' + [
          { n: "nom", l: "Nom du garage", req: true }, { n: "telephone", l: "Téléphone", t: "tel" },
          { n: "adresse", l: "Adresse" }, { n: "email", l: "E-mail", t: "email", hint: "Les réponses des clients aux rappels arrivent ici." },
          { n: "code_postal", l: "Code postal" }, { n: "ville", l: "Ville" },
          { n: "site_web", l: "Site web ou page Facebook" }, { n: "postes", l: "Nombre de postes de travail", t: "number", min: 1, max: 6 },
          { n: "heure_ouverture", l: "Agenda : début de journée", t: "number", min: 0, max: 23, hint: "Heure, ex. 8" }, { n: "heure_fermeture", l: "Agenda : fin de journée", t: "number", min: 1, max: 24, hint: "Heure, ex. 19" },
          { n: "horaires", l: "Horaires affichés aux clients", t: "textarea", ph: "Mardi au vendredi 8h30-12h / 14h-18h30\nSamedi 9h-12h" }
        ].map(function (f) { return fieldHTML(f, g); }).join("") + '</div><div class="row end"><button class="btn primary" type="submit">Enregistrer</button></div></form>';
    } else if (t === "prestations") {
      var ps = S.D.prestations.slice().sort(function (a, b) { return (a.ordre - b.ordre) || a.libelle.localeCompare(b.libelle, "fr"); });
      body = '<section class="card stack"><p class="muted" style="margin:0">Ces prestations se choisissent en un clic dans les devis et factures. Prix hors taxes.</p><div class="scroll-x"><table><thead><tr><th>Prestation</th><th class="r">Prix HT</th><th class="r">TTC</th><th>Visible</th><th></th></tr></thead><tbody>' +
        ps.map(function (p) {
          return '<tr><td><input data-p="libelle" data-id="' + p.id + '" value="' + esc(p.libelle) + '" aria-label="Libellé"></td><td style="width:120px"><input type="number" step="0.01" min="0" data-p="prix_ht" data-id="' + p.id + '" value="' + p.prix_ht + '" aria-label="Prix HT"></td><td class="r num small">' + eur(p.prix_ht * (1 + g.taux_tva / 100)) + '</td><td><input type="checkbox" data-p="actif" data-id="' + p.id + '"' + (p.actif ? " checked" : "") + ' aria-label="Visible dans les devis"></td><td><button class="btn sm ghost danger" type="button" data-a="prest-del" data-id="' + p.id + '" aria-label="Supprimer">✕</button></td></tr>';
        }).join("") + '</tbody></table></div><div class="row between"><button class="btn" data-a="prest-new" type="button">Ajouter une prestation</button>' +
        (g.prestations_ok ? chip("Tarifs vérifiés", "ok") : '<button class="btn primary" data-a="prest-ok" type="button">J\'ai vérifié mes tarifs</button>') + '</div><p class="small muted" style="margin:0">Les modifications sont enregistrées automatiquement. Taux horaire de main-d\'œuvre : réglable dans « Devis et factures ».</p></section>';
    } else if (t === "facturation") {
      body = '<form class="card stack" id="regForm" data-reg="facturation"><p class="muted" style="margin:0">Ces informations apparaissent en bas de chaque devis et facture. Le SIRET est obligatoire sur les factures.</p><div class="fields">' + [
        { n: "raison_sociale", l: "Raison sociale", ph: g.nom }, { n: "forme_juridique", l: "Forme juridique et capital", ph: "SARL au capital de 10 000 €" },
        { n: "siret", l: "SIRET", ph: "123 456 789 00012" }, { n: "tva_intra", l: "N° de TVA intracommunautaire", ph: "FR12 123456789" },
        { n: "rcs", l: "RCS ou Répertoire des métiers", ph: "RM 123 456 789 Hérault" }, { n: "taux_tva", l: "Taux de TVA (%)", t: "number", step: "0.1", min: 0, hint: "Mettez 0 si vous êtes en franchise de TVA, et ajoutez la mention « TVA non applicable, art. 293 B du CGI » ci-dessous." },
        { n: "taux_horaire", l: "Taux horaire main-d'œuvre (€ HT)", t: "number", step: "0.5", min: 0 }, { n: "validite_devis_jours", l: "Validité des devis (jours)", t: "number", min: 1 },
        { n: "conditions_paiement", l: "Conditions de paiement (factures)", t: "textarea" }, { n: "mentions_facture", l: "Mentions légales des factures", t: "textarea" },
        { n: "mentions_devis", l: "Mentions des devis", t: "textarea" }
      ].map(function (f) { return fieldHTML(f, g); }).join("") + '</div><div class="row end"><button class="btn" type="button" data-a="reg-apercu">Aperçu d\'un devis</button><button class="btn primary" type="submit">Enregistrer</button></div></form>';
    } else if (t === "rappels") {
      var ex = { prenom: "Julien", nom: "Julien Marchand", moto: "Yamaha MT-07", garage: g.nom, telephone: g.telephone || "", echeance: "le " + M.dateFr(M.addDays(M.iso(), 12)), lien: new URL("motard.html", location.href).href.split("#")[0] + "?t=…" };
      body = '<form class="card stack" id="regForm" data-reg="rappels"><div class="fields">' + [
        { n: "rappel_delai_mois", l: "Entretien conseillé tous les (mois)", t: "number", min: 1, max: 36, hint: "Utilisé quand la date de prochain entretien n'est pas renseignée." },
        { n: "rappel_avance_jours", l: "Relancer combien de jours avant", t: "number", min: 0, max: 120 },
        { n: "rappel_sujet", l: "Objet de l'e-mail", full: true },
        { n: "rappel_texte", l: "Message", t: "textarea", hint: "Mots remplacés automatiquement : {prenom} {nom} {moto} {echeance} {garage} {telephone} {lien} (lien de l'espace client)." }
      ].map(function (f) { return fieldHTML(f, g); }).join("") + '</div><div><div class="lbl">Aperçu</div><div class="mail-prev" id="mailPrev"><b>' + esc(M.remplir(g.rappel_sujet, ex)) + "</b>\n\n" + esc(M.remplir(g.rappel_texte, ex)) + '</div></div><div class="row end"><button class="btn primary" type="submit">Enregistrer</button></div></form>';
    } else {
      body = '<div class="stack"><section class="card stack"><h2>Compte</h2><p style="margin:0">Connecté avec <b>' + esc(S.user.email) + "</b>" + (db.mode === "local" ? " (mode démo local)" : "") + '</p><div class="row">' + (db.mode !== "local" ? '<button class="btn" data-a="mdp" type="button">Changer le mot de passe</button>' : "") + '<button class="btn" data-a="logout" type="button">Se déconnecter</button></div></section>' +
        (db.mode !== "local" ? supportHTML() : "") +
        '<section class="card stack"><h2>Vos données</h2><p class="muted" style="margin:0">Vos données vous appartiennent. Exportez-les à tout moment, par exemple à la fin de l\'essai.</p><div class="row"><button class="btn" data-a="export-json" type="button">Tout exporter (JSON)</button><button class="btn" data-a="export-csv" type="button">Clients et motos (Excel / CSV)</button></div></section>' +
        (db.mode === "local" ? '<section class="card stack"><h2>Mode démo local</h2><p class="muted" style="margin:0">Les données sont enregistrées dans ce navigateur uniquement. Idéal pour une présentation.</p><div class="row"><button class="btn" data-a="seed" type="button">Ajouter des données d\'exemple</button><button class="btn danger" data-a="wipe" type="button">Tout effacer</button></div></section>' : "") + "</div>";
    }
    return head("Réglages", "Personnalisez Motavia pour " + esc(g.nom) + ".", "") +
      '<div class="tabs" role="tablist">' + TABS.map(function (x) { return '<button type="button" role="tab" data-a="reg-tab" data-tab="' + x[0] + '" aria-selected="' + (t === x[0]) + '">' + x[1] + "</button>"; }).join("") + "</div>" + body;
  };
  V.reglages.after = function () {
    supportInit();
    var f = document.getElementById("regForm");
    if (f) {
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        act(async function () {
          var fields = Array.prototype.slice.call(f.querySelectorAll("[name]")).filter(function (el) { return el.type !== "file"; });
          var patch = {};
          fields.forEach(function (el) { patch[el.name] = el.type === "number" ? (el.value === "" ? null : Number(el.value)) : el.value.trim(); });
          if ("nom" in patch && !patch.nom) throw new Error("Le nom du garage est obligatoire.");
          ["postes", "heure_ouverture", "heure_fermeture", "taux_tva", "taux_horaire", "validite_devis_jours", "rappel_delai_mois", "rappel_avance_jours"].forEach(function (k) { if (k in patch && patch[k] == null) delete patch[k]; });
          if ("postes" in patch) patch.postes = Math.max(1, Math.min(6, patch.postes));
          if ("heure_fermeture" in patch && patch.heure_fermeture <= patch.heure_ouverture) throw new Error("La fin de journée doit être après le début.");
          await saveGarage(patch); toast("Réglages enregistrés."); render();
        });
      });
      if (f.getAttribute("data-reg") === "rappels") f.addEventListener("input", function () {
        var g = S.g, ex = { prenom: "Julien", nom: "Julien Marchand", moto: "Yamaha MT-07", garage: g.nom, telephone: g.telephone || "", echeance: "le " + M.dateFr(M.addDays(M.iso(), 12)), lien: "https://…" };
        document.getElementById("mailPrev").innerHTML = "<b>" + esc(M.remplir(f.elements.rappel_sujet.value, ex)) + "</b>\n\n" + esc(M.remplir(f.elements.rappel_texte.value, ex));
      });
      var col = document.getElementById("couleur"); if (col) col.oninput = function () { M.appliquerCouleur(col.value); };
      var lg = document.getElementById("logoIn"); if (lg) lg.onchange = function () { if (lg.files[0]) act(function () { return chargerLogo(lg.files[0]); }); };
    }
    document.querySelectorAll("[data-p]").forEach(function (el) {
      el.addEventListener("change", function () {
        act(async function () {
          var k = el.getAttribute("data-p"), v = k === "actif" ? el.checked : k === "prix_ht" ? Math.max(0, Number(el.value) || 0) : el.value.trim();
          if (k === "libelle" && !v) throw new Error("Le libellé ne peut pas être vide.");
          var patch = {}; patch[k] = v; await upd("prestations", el.getAttribute("data-id"), patch); toast("Prestation enregistrée."); if (k === "prix_ht") render();
        });
      });
    });
  };
  function chargerLogo(file) {
    return new Promise(function (resolve, reject) {
      if (file.size > 8e6) return reject(new Error("Image trop lourde (8 Mo maximum)."));
      var rd = new FileReader();
      rd.onload = function () {
        var img = new Image();
        img.onload = function () {
          var max = 320, r = Math.min(1, max / Math.max(img.width || max, img.height || max)), w = Math.round((img.width || max) * r), h = Math.round((img.height || max) * r);
          var cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(img, 0, 0, w, h);
          var url = cv.toDataURL("image/png"); if (url.length > 300000) url = cv.toDataURL("image/jpeg", 0.85);
          saveGarage({ logo: url }).then(function () {
            var pv = document.getElementById("logoPrev"); if (pv) pv.innerHTML = '<img src="' + url + '" alt="Logo du garage">';
            nav(); toast("Logo enregistré."); resolve();
          }, reject);
        };
        img.onerror = function () { reject(new Error("Image illisible.")); };
        img.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }

  /* ================= Actions (clics) ================= */
  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-a]"); if (!el || el.closest("dialog")) return;
    if (el.tagName === "SELECT" || (el.tagName === "INPUT" && el.type !== "checkbox")) return;
    var a = el.getAttribute("data-a"), id = el.getAttribute("data-id");
    var H = ACTIONS[a]; if (!H) return;
    if (el.tagName === "A" && a !== "reg-tab" && a !== "doc-tab") ev.preventDefault();
    act(function () { return H(id, el); });
  });
  var ACTIONS = {
    "day": function (id, el) { var d = Number(el.getAttribute("data-d")); S.day = d === 0 ? M.iso() : M.addDays(S.day, d); S.rdv = null; render(); },
    "rdv-new": function () { return formRdv(null, { date: S.route === "agenda" ? S.day : M.iso() }); },
    "rdv-pour": function (id, el) { return formRdv(null, { client_id: el.getAttribute("data-c"), moto_id: el.getAttribute("data-m") || "", date: M.iso() }); },
    "rdv-sel": function (id) { S.rdv = id; render(); },
    "rdv-edit": function (id) { return formRdv(byId("rdv", id)); },
    "rdv-planifier": function (id) { return formRdv(byId("rdv", id)); },
    "rdv-prevenir": function (id) { prevenirRdv(byId("rdv", id)); },
    "rdv-arrive": async function (id) { await arriveeRdv(byId("rdv", id)); render(); },
    "rdv-refuser": async function (id) {
      var r = byId("rdv", id), c = cl(r.client_id);
      if (!await confirmer("Refuser cette demande ?", "La demande sera annulée. Vous pourrez proposer une autre date au client.", "Refuser")) return;
      await upd("rdv", id, { statut: "annule" }); render();
      contacter(c, "Votre demande de rendez-vous", "Bonjour " + prenom(c) + ",\n\nNous ne pouvons pas vous recevoir le " + M.dateFr(r.date_souhaitee) + ". Pouvez-vous nous proposer une autre date, ou nous appeler" + (S.g.telephone ? " au " + S.g.telephone : "") + " ?\n\n" + S.g.nom);
    },
    "rdv-del": async function (id) { if (await confirmer("Supprimer ce rendez-vous ?", "Il disparaîtra de l'agenda.", "Supprimer", true)) { await del("rdv", id); S.rdv = null; render(); } },
    "client": function (id) { S.client = id; render(); },
    "voir-client": function (id) { S.client = id; S.q = ""; go("clients"); },
    "client-new": async function () { var c = await formClient(); if (c) { S.client = c.id; S.q = ""; render(); } },
    "client-edit": function (id) { return formClient(cl(id)); },
    "client-export": function (id) {
      var c = cl(id), motos = motosDe(id);
      download("motavia-" + c.nom.replace(/\W+/g, "-").toLowerCase() + ".json", JSON.stringify({ client: c, motos: motos.map(function (m) { return Object.assign({}, m, { interventions: S.D.interventions.filter(function (i) { return i.moto_id === m.id; }) }); }),
        documents: S.D.documents.filter(function (d) { return d.client_id === id; }), rendez_vous: S.D.rdv.filter(function (r) { return r.client_id === id; }) }, null, 2));
    },
    "lien-motard": function (id) {
      var c = cl(id), g = S.g;
      contacter(c, "Votre carnet d'entretien chez " + g.nom, "Bonjour " + prenom(c) + ",\n\nRetrouvez l'historique d'entretien de votre moto, vos devis et vos factures, et demandez un rendez-vous en ligne :\n" + lienMotard(c) + "\n\nCe lien est personnel, ne le partagez pas.\n\n" + g.nom, "Espace Motavia de " + c.nom);
    },
    "moto-new": function (id) { return formMoto(id); },
    "moto-edit": function (id) { var m = mo(id); return formMoto(m.client_id, m); },
    "inter-new": function (id) { return formIntervention(mo(id)); },
    "inter-edit": function (id) { var it = byId("interventions", id); return formIntervention(mo(it.moto_id), it); },
    "devis-new": function () { nouveauDevis(); },
    "devis-pour": function (id, el) { nouveauDevis({ client_id: el.getAttribute("data-c"), moto_id: el.getAttribute("data-m") || "" }); },
    "facture-new": function () { nouvelleFacture(); },
    "doc-tab": function (id, el) { S.docTab = el.getAttribute("data-tab"); if (S.route === "documents") render(); },
    "doc-voir": function (id) { apercu(byId("documents", id)); },
    "doc-edit": function (id) { modifierDoc(byId("documents", id)); },
    "doc-edit-copie": function (id) { var d = byId("documents", id); nouveauDevis({ client_id: d.client_id || "", moto_id: d.moto_id || "", lignes: JSON.parse(JSON.stringify(d.lignes)), notes: d.notes || "", taux_tva: d.taux_tva }); },
    "doc-envoyer": async function (id) { var d = byId("documents", id); if (d.statut === "brouillon") d = await upd("documents", id, { statut: "envoye", envoye_le: new Date().toISOString() }); render(); envoyerDevis(d); },
    "doc-envoyer-f": function (id) { envoyerFacture(byId("documents", id)); },
    "doc-accepte": async function (id) { await upd("documents", id, { statut: "accepte", repondu_le: new Date().toISOString() }); toast("Devis marqué comme accepté."); render(); },
    "doc-refuse": async function (id) { await upd("documents", id, { statut: "refuse", repondu_le: new Date().toISOString() }); toast("Devis marqué comme refusé."); render(); },
    "doc-atelier": async function (id) {
      var d = byId("documents", id); if (!d.client_id) throw new Error("Le client de ce devis a été supprimé.");
      await add("travaux", { client_id: d.client_id, moto_id: d.moto_id, titre: d.lignes.map(function (l) { return l.libelle; }).join(", ").slice(0, 160), devis_id: d.id, etape: 0 });
      await upd("documents", id, { statut: "atelier" }); toast("Moto ajoutée à l'atelier."); go("atelier");
    },
    "doc-facturer": function (id) { var d = byId("documents", id), tr = S.D.travaux.filter(function (t) { return t.devis_id === id && !t.termine; })[0]; nouvelleFacture({ devis: d, travail: tr }); },
    "doc-payee": async function (id) { await upd("documents", id, { statut: "payee", paye_le: new Date().toISOString() }); toast("Facture marquée payée."); render(); },
    "doc-del": async function (id) { var d = byId("documents", id); if (await confirmer("Supprimer le devis " + d.numero + " ?", "Cette action est définitive.", "Supprimer", true)) { await del("documents", id); toast("Devis supprimé."); render(); } },
    "ligne-add": function () { S.edit.lignes.push(ligneVide()); render(); var ins = document.querySelectorAll('[data-e="prest"]'); if (ins.length) ins[ins.length - 1].focus(); },
    "ligne-del": function (id, el) { S.edit.lignes.splice(Number(el.getAttribute("data-i")), 1); render(); },
    "ed-annuler": function () { S.edit = null; go("documents"); },
    "ed-apercu": function () { var e = S.edit, row = docRow(e, "brouillon"); row.numero = e.numero || ""; apercu(row); },
    "ed-save": async function () { var d = await enregistrerDoc("brouillon"); S.edit = null; S.docTab = "devis"; go("documents"); toast("Devis " + d.numero + " enregistré en brouillon."); },
    "ed-envoyer": async function () { var d = await enregistrerDoc("envoye"); S.edit = null; S.docTab = "devis"; go("documents"); envoyerDevis(d); },
    "ed-emettre": function () { return emettreFacture(); },
    "travail-new": function () { return formTravail(); },
    "travail-pour": function (id, el) { return formTravail({ client_id: el.getAttribute("data-c"), moto_id: el.getAttribute("data-m") || "" }); },
    "job-next": async function (id) {
      var j = byId("travaux", id); j = await upd("travaux", id, { etape: Math.min(3, j.etape + 1) }); render();
      toast("Étape « " + M.ETAPES[j.etape] + " ». Le client la voit dans son espace.");
      if (j.etape === 3) ACTIONS["job-prevenir"](id);
    },
    "job-back": async function (id) { var j = byId("travaux", id); await upd("travaux", id, { etape: Math.max(0, j.etape - 1) }); render(); },
    "job-prevenir": function (id) {
      var j = byId("travaux", id), c = cl(j.client_id), m = mo(j.moto_id), g = S.g;
      var msg = j.etape === 3 ? "votre " + M.motoNom(m) + " est prête ! Vous pouvez venir la récupérer" + (g.horaires ? " (horaires : " + g.horaires.replace(/\n/g, ", ") + ")" : "") + "."
        : j.etape === 2 ? "nous attendons une pièce pour votre " + M.motoNom(m) + ". Nous vous prévenons dès qu'elle est arrivée."
        : "nous travaillons sur votre " + M.motoNom(m) + " (" + j.titre + ").";
      contacter(c, "Votre " + M.motoNom(m) + " · " + g.nom, "Bonjour " + prenom(c) + ",\n\n" + msg.charAt(0).toUpperCase() + msg.slice(1) + "\nSuivi en ligne : " + lienMotard(c) + "\n\n" + g.nom + (g.telephone ? "\n" + g.telephone : ""));
    },
    "job-facturer": function (id) { nouvelleFacture({ travail: byId("travaux", id) }); },
    "job-del": async function (id) { if (await confirmer("Retirer cette moto de l'atelier ?", "Le travail est retiré sans facture.", "Retirer", true)) { await del("travaux", id); render(); } },
    "rap-sel": function (id, el) { S.sel[id] = el.checked; render(); },
    "rap-manuel": function (id) {
      var x = rappelsDus().filter(function (r) { return r.m.id === id; })[0], msg = messageRappel(x);
      contacter(x.c, msg.sujet, msg.texte, "Rappel pour " + x.c.nom, function (k) {
        act(async function () { await add("rappels", { client_id: x.c.id, moto_id: x.m.id, canal: k + "-manuel", statut: "envoye" }); render(); });
      });
    },
    "rap-envoyer": async function () {
      var list = rappelsDus().filter(function (x) { return S.sel[x.m.id] && x.c.consentement_rappels && x.c.email; });
      if (!list.length) return;
      if (!await confirmer("Envoyer " + list.length + " rappel(s) par e-mail ?", "Chaque client reçoit le message défini dans Réglages > Rappels, avec le lien vers son espace.", "Envoyer")) return;
      try {
        var res = await db.fn("envoyer-rappels", { garage_id: S.g.id, envois: list.map(function (x) { var m = messageRappel(x); return { client_id: x.c.id, moto_id: x.m.id, sujet: m.sujet, texte: m.texte }; }) });
        var ok = (res.resultats || []).filter(function (r) { return r.ok; }).length, ko = (res.resultats || []).length - ok;
        S.D.rappels = await db.list("rappels", { garage_id: S.g.id }); S.sel = {}; render();
        toast(ok + " rappel(s) envoyé(s)" + (ko ? ", " + ko + " en échec (voir « Derniers envois »)." : "."), ko > 0);
      } catch (e) {
        infoModal("Envoi automatique indisponible", "<p style=\"margin:0\">" + esc(e.message) + "</p><p class=\"muted\">Vous pouvez envoyer chaque rappel depuis votre téléphone ou votre messagerie avec le bouton « Message… » de chaque ligne.</p>");
      }
    },
    "reg-tab": function (id, el) { S.reg = el.getAttribute("data-tab"); if (S.route === "reglages") render(); },
    "swatch": function (id, el) { var c = el.getAttribute("data-c"), i = document.getElementById("couleur"); i.value = c; M.appliquerCouleur(c); },
    "logo-del": async function () { await saveGarage({ logo: null }); render(); },
    "reg-apercu": function () {
      var t = M.totaux([{ qte: 1, pu_ht: 75 }, { qte: 1, pu_ht: 62 }], S.g.taux_tva);
      apercu({ type: "devis", numero: "D-" + new Date().getFullYear() + "-0000", date: M.iso(), client_nom: "Julien Marchand", client_adresse: "12 rue des Arts\n34500 Béziers", moto_libelle: "Yamaha MT-07 · GH-482-TS (2021)",
        lignes: [{ libelle: "Vidange et filtre à huile", qte: 1, pu_ht: 75 }, { libelle: "Plaquettes de frein avant", qte: 1, pu_ht: 62 }], taux_tva: S.g.taux_tva, total_ht: t.ht, total_tva: t.tva, total_ttc: t.ttc });
    },
    "prest-new": function () {
      return form({ title: "Nouvelle prestation", fields: [{ n: "libelle", l: "Prestation", req: true, full: true, ph: "Changement de batterie" }, { n: "prix_ht", l: "Prix HT (€)", t: "number", step: "0.01", min: 0, req: true }],
        onSubmit: async function (v) { await add("prestations", { libelle: v.libelle, prix_ht: v.prix_ht, ordre: S.D.prestations.length + 1 }); toast("Prestation ajoutée."); render(); } });
    },
    "prest-del": async function (id) { if (await confirmer("Supprimer cette prestation ?", "Les devis existants ne changent pas.", "Supprimer", true)) { await del("prestations", id); render(); } },
    "prest-ok": async function () { await saveGarage({ prestations_ok: true }); toast("Tarifs validés."); render(); },
    "mdp": function () { return form({ title: "Nouveau mot de passe", fields: [{ n: "pw", l: "Nouveau mot de passe", t: "password", req: true, ac: "new-password", hint: "8 caractères minimum." }], onSubmit: async function (v) { if (v.pw.length < 8) throw new Error("8 caractères minimum."); await db.auth.setPassword(v.pw); toast("Mot de passe modifié."); } }); },
    "logout": async function () { await db.auth.signOut(); location.hash = ""; location.reload(); },
    "export-json": function () { download("motavia-" + S.g.nom.replace(/\W+/g, "-").toLowerCase() + "-" + M.iso() + ".json", JSON.stringify(Object.assign({ garage: S.g, exporte_le: new Date().toISOString() }, S.D), null, 2)); },
    "export-csv": function () {
      var rows = [["Client", "Téléphone", "E-mail", "Accord rappels", "Moto", "Immatriculation", "Année", "Kilométrage", "Prochain entretien", "Dernière intervention"]];
      clientsTries().forEach(function (c) {
        var ms = motosDe(c.id); if (!ms.length) ms = [null];
        ms.forEach(function (m) {
          var last = m ? derniere(S.D.interventions.filter(function (i) { return i.moto_id === m.id; }), "date") : null;
          rows.push([c.nom, c.telephone, c.email, c.consentement_rappels ? "oui" : "non", m ? M.motoNom(m) : "", m && m.plaque, m && m.annee, m && m.km, m && m.prochain_entretien, last ? last.date + " " + last.titre : ""]);
        });
      });
      download("motavia-clients-" + M.iso() + ".csv", "﻿" + rows.map(function (r) { return r.map(function (x) { return '"' + String(x == null ? "" : x).replace(/"/g, '""') + '"'; }).join(";"); }).join("\r\n"), "text/csv;charset=utf-8");
    },
    "seed": async function () { await exemples(); toast("Données d'exemple ajoutées."); go("tableau"); },
    "wipe": async function () { if (await confirmer("Tout effacer ?", "Toutes les données de ce navigateur seront supprimées.", "Tout effacer", true)) { db.reset(); location.hash = ""; location.reload(); } }
  };

  /* Saisie dans l'éditeur de devis/facture, sans tout redessiner. */
  document.addEventListener("input", function (ev) {
    var el = ev.target, k = el.getAttribute && el.getAttribute("data-e"); if (!k || !S.edit) return;
    var i = Number(el.getAttribute("data-i")), e = S.edit;
    if (k === "libelle") e.lignes[i].libelle = el.value;
    else if (k === "qte" || k === "pu") {
      e.lignes[i][k === "qte" ? "qte" : "pu_ht"] = el.value === "" ? 0 : Number(el.value);
      var t = document.querySelector('[data-tot="' + i + '"]'); if (t) t.textContent = eur((Number(e.lignes[i].qte) || 0) * (Number(e.lignes[i].pu_ht) || 0));
    }
    else if (k === "tva") e.taux_tva = el.value === "" ? 0 : Number(el.value);
    else if (k === "date") e.date = el.value || M.iso();
    else if (k === "notes") e.notes = el.value;
    else if (k === "km") e.km = el.value;
    else if (k === "titre") e.titre = el.value;
    else if (k === "hist" || k === "majent") e[k] = el.checked;
    edTotaux();
  });
  document.addEventListener("change", function (ev) {
    var el = ev.target, k = el.getAttribute && el.getAttribute("data-e"); if (!k || !S.edit) return;
    var e = S.edit, i = Number(el.getAttribute("data-i"));
    act(async function () {
      if (k === "client") {
        if (el.value === "__new") { var c = await formClient(); e.client_id = c ? c.id : e.client_id; } else e.client_id = el.value;
        var ms = motosDe(e.client_id); e.moto_id = ms.length === 1 ? ms[0].id : "";
        var m1 = mo(e.moto_id); if (m1) e.km = m1.km; render();
      } else if (k === "moto") {
        if (el.value === "__new") { var m = await formMoto(e.client_id); e.moto_id = m ? m.id : ""; } else e.moto_id = el.value;
        var m2 = mo(e.moto_id); if (m2) e.km = m2.km; render();
      } else if (k === "prest" && el.value) {
        if (el.value === "__mo") { e.lignes[i].libelle = "Main-d'œuvre"; e.lignes[i].pu_ht = Number(S.g.taux_horaire) || 0; }
        else { var p = byId("prestations", el.value); e.lignes[i].libelle = p.libelle; e.lignes[i].pu_ht = Number(p.prix_ht); }
        if (!e.lignes[i].qte) e.lignes[i].qte = 1;
        render();
      }
    });
  });

  /* ================= Données d'exemple (mode démo) ================= */
  async function exemples() {
    var today = M.iso(), y = new Date().getFullYear();
    var data = [
      ["Julien Marchand", "06 12 34 56 78", "julien.marchand@exemple.fr", "Yamaha", "MT-07", 2021, "GH-482-TS", 24380, [[-92, 23950, "Vidange et filtre à huile", 119]], M.addDays(today, 10)],
      ["Camille Roussel", "06 98 76 54 32", "camille.roussel@exemple.fr", "Triumph", "Street Triple", 2019, "EF-120-KM", 41200, [[-380, 36500, "Révision 40 000 km", 289]], null],
      ["Antoine Girard", "07 11 22 33 44", "antoine.girard@exemple.fr", "Honda", "CB650R", 2022, "KL-903-PD", 12850, [[-160, 10200, "Première révision", 165]], M.addDays(today, 200)],
      ["Sofia Benali", "06 55 44 33 22", "", "Kawasaki", "Z900", 2020, "BC-557-RW", 29760, [[-210, 27400, "Kit chaîne complet", 236]], M.addDays(today, -5)]
    ];
    var cs = [];
    for (var i = 0; i < data.length; i++) {
      var d = data[i];
      var c = await add("clients", { nom: d[0], telephone: d[1], email: d[2] || null, consentement_rappels: i !== 1, adresse: (10 + i) + " avenue de la Gare\n34500 Béziers" });
      var m = await add("motos", { client_id: c.id, marque: d[3], modele: d[4], annee: d[5], plaque: d[6], km: d[7], prochain_entretien: d[9] });
      for (var j = 0; j < d[8].length; j++) { var h = d[8][j]; await add("interventions", { moto_id: m.id, date: M.addDays(today, h[0]), km: h[1], titre: h[2], montant_ttc: h[3], preuve: "v" }); }
      cs.push({ c: c, m: m });
    }
    var at = function (hh, mm) { var p = today.split("-"); return new Date(+p[0], +p[1] - 1, +p[2], hh, mm).toISOString(); };
    await add("rdv", { client_id: cs[0].c.id, moto_id: cs[0].m.id, debut: at(9, 0), duree_min: 60, poste: 1, motif: "Vidange et filtre", statut: "arrive" });
    await add("rdv", { client_id: cs[1].c.id, moto_id: cs[1].m.id, debut: at(10, 30), duree_min: 120, poste: 2, motif: "Bruit au freinage", statut: "confirme" });
    await add("rdv", { client_id: cs[2].c.id, moto_id: cs[2].m.id, debut: at(14, 0), duree_min: 90, poste: 1, motif: "Pneus avant et arrière", statut: "confirme" });
    await add("rdv", { client_id: cs[3].c.id, moto_id: cs[3].m.id, date_souhaitee: M.addDays(today, 3), motif: "Révision 30 000 km", statut: "demande" });
    var l1 = [{ libelle: "Pneu avant, montage et équilibrage", qte: 1, pu_ht: 107 }, { libelle: "Pneu arrière, montage et équilibrage", qte: 1, pu_ht: 135 }], t1 = M.totaux(l1, S.g.taux_tva);
    await add("documents", { type: "devis", date: today, client_id: cs[2].c.id, moto_id: cs[2].m.id, client_nom: cs[2].c.nom, moto_libelle: M.motoLabel(cs[2].m), lignes: l1, taux_tva: S.g.taux_tva, total_ht: t1.ht, total_tva: t1.tva, total_ttc: t1.ttc, statut: "envoye", envoye_le: new Date().toISOString() });
    await add("travaux", { client_id: cs[0].c.id, moto_id: cs[0].m.id, titre: "Vidange et filtre", etape: 1 });
    void y;
  }

  /* ================= Connexion ================= */
  function authView(mode, msg) {
    mode = mode || (/mode=inscription/.test(location.search) ? "signup" : "login");
    var local = db.mode === "local";
    root.innerHTML = '<div class="auth"><form class="card stack" id="authForm" novalidate><div class="auth-logo"><img src="../assets/logo/motavia-symbole-rouge.svg" width="38" height="38" alt=""><div><h1 style="font-size:1.3rem">Motavia</h1><div class="small muted">Espace garage</div></div></div>' +
      (local ? '<div class="mode-local"><b>Mode démo local.</b> Aucune base en ligne n\'est configurée : les données restent sur cet appareil. Entrez n\'importe quel e-mail.</div>' : "") +
      (mode === "reset" ? '<p class="muted" style="margin:0">Entrez votre e-mail : vous recevrez un lien pour choisir un nouveau mot de passe.</p>' : '<div class="tabs" style="margin:0"><button type="button" data-m="login" aria-selected="' + (mode === "login") + '">Se connecter</button><button type="button" data-m="signup" aria-selected="' + (mode === "signup") + '">Créer le compte du garage</button></div>') +
      '<div><label for="aEmail">E-mail</label><input id="aEmail" type="email" autocomplete="email" required></div>' +
      (mode !== "reset" && !local ? '<div><label for="aPw">Mot de passe</label><input id="aPw" type="password" autocomplete="' + (mode === "signup" ? "new-password" : "current-password") + '" required>' + (mode === "signup" ? '<div class="hint">8 caractères minimum.</div>' : "") + "</div>" : "") +
      '<div class="merr" id="aErr"' + (msg ? "" : " hidden") + ' style="color:var(--danger);font-weight:600">' + esc(msg || "") + "</div>" +
      (mode === "signup" && !local ? '<label class="check"><input type="checkbox" id="aCgu"><span>J\'accepte les <a href="conditions.html" target="_blank" rel="noopener">conditions de la version pilote</a> et le traitement de mes données pour l\'utiliser.</span></label>' : "") +
      '<button class="btn primary" type="submit" style="justify-content:center">' + (mode === "login" ? "Se connecter" : mode === "signup" ? "Créer mon espace" : "Envoyer le lien") + "</button>" +
      (mode === "login" && !local ? '<button class="linkbtn small" type="button" data-m="reset">Mot de passe oublié ?</button>' : mode === "reset" ? '<button class="linkbtn small" type="button" data-m="login">Retour à la connexion</button>' : "") + "</form><p class=\"small center\" style=\"margin-top:14px\"><a href=\"../\">← Retour au site Motavia</a></p></div>";
    var f = document.getElementById("authForm"), errB = document.getElementById("aErr");
    f.querySelectorAll("[data-m]").forEach(function (b) { b.onclick = function () { authView(b.getAttribute("data-m")); }; });
    f.onsubmit = async function (e) {
      e.preventDefault(); errB.hidden = true;
      var email = document.getElementById("aEmail").value.trim(), pwEl = document.getElementById("aPw"), pw = pwEl ? pwEl.value : "";
      var btn = f.querySelector('[type="submit"]'); btn.disabled = true;
      try {
        if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Entrez une adresse e-mail valide.");
        if (mode === "reset") { await db.auth.reset(email); errB.style.color = "var(--ok)"; errB.textContent = "Si un compte existe, un e-mail vient d'être envoyé."; errB.hidden = false; btn.disabled = false; return; }
        if (!local && mode === "signup" && pw.length < 8) throw new Error("Le mot de passe doit faire au moins 8 caractères.");
        if (!local && mode === "signup" && !document.getElementById("aCgu").checked) throw new Error("Acceptez les conditions pour créer votre espace.");
        if (mode === "signup") {
          var r = await db.auth.signUp(email, pw);
          if (r.confirm) { errB.style.color = "var(--ok)"; errB.textContent = "Compte créé. Ouvrez l'e-mail de confirmation reçu, puis connectez-vous."; errB.hidden = false; btn.disabled = false; return; }
          S.user = r.user;
        } else S.user = await db.auth.signIn(email, pw);
        await demarrer();
      } catch (err) { errB.style.color = ""; errB.textContent = err.message; errB.hidden = false; btn.disabled = false; }
    };
    document.getElementById("aEmail").focus();
  }
  function onboarding() {
    root.innerHTML = '<div class="auth"><form class="card stack" id="obForm"><div class="auth-logo"><img src="../assets/logo/motavia-symbole-rouge.svg" width="38" height="38" alt=""><div><h1 style="font-size:1.3rem">Bienvenue sur Motavia</h1><div class="small muted">Créons l\'espace de votre garage.</div></div></div>' +
      '<div><label for="obNom">Nom du garage</label><input id="obNom" required placeholder="Moto Passion Béziers"></div>' +
      (db.mode === "local" ? '<label class="check"><input type="checkbox" id="obEx" checked><span>Ajouter quelques clients et rendez-vous d\'exemple pour découvrir l\'application</span></label>' : "") +
      '<div class="merr" id="obErr" hidden style="color:var(--danger);font-weight:600"></div><button class="btn primary" type="submit" style="justify-content:center">Créer mon garage</button><button class="linkbtn small" type="button" id="obOut">Se déconnecter</button></form></div>';
    document.getElementById("obOut").onclick = async function () { await db.auth.signOut(); location.reload(); };
    document.getElementById("obForm").onsubmit = async function (e) {
      e.preventDefault();
      var nom = document.getElementById("obNom").value.trim(), ex = document.getElementById("obEx"), errB = document.getElementById("obErr");
      if (!nom) { errB.textContent = "Indiquez le nom du garage."; errB.hidden = false; return; }
      try {
        await db.rpc("creer_garage", { p_nom: nom }); await loadAll();
        shell(); if (ex && ex.checked) await exemples();
        S.reg = "identite"; location.hash = ex && ex.checked ? "tableau" : "reglages"; S.route = location.hash.slice(1); render();
        toast(ex && ex.checked ? "Garage créé avec des données d'exemple." : "Garage créé. Complétez vos informations.");
      } catch (err) { errB.textContent = err.message; errB.hidden = false; }
    };
    document.getElementById("obNom").focus();
  }
  async function demarrer() {
    root.innerHTML = '<div class="loading">Chargement de votre garage…</div>';
    S.isAdmin = false;
    if (db.mode !== "local") { try { S.isAdmin = !!(await db.rpc("est_admin")); } catch (e) { S.isAdmin = false; } }
    await loadAll();
    if (!S.g) {
      if (!S.isAdmin) return onboarding();
      shell(); S.route = "admin"; render(); return;
    }
    shell(); S.route = location.hash.slice(1) || "tableau"; if (!V[S.route] || S.route === "editeur") S.route = "tableau";
    render();
  }
  async function rafraichir() {
    if ((!S.g && !S.isAdmin) || S.route === "editeur" || document.querySelector("dialog[open]") || document.hidden) return;
    var a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
    try { await loadAll(); if (S.route === "admin") ADM.fresh = false; render(); } catch (e) {}
  }
  setInterval(rafraichir, 60000);
  window.addEventListener("focus", rafraichir);

  /* ================= Espace administrateur (créateur du site) ================= */
  var ADM = { stats: null, taches: [], tickets: [], fresh: false, busy: false, erreur: "", ticket: null, filtre: "ouvert", tacheFiltre: "tout" };
  var STAT_TACHE = { a_faire: "À faire", en_cours: "En cours", fait: "Fait" };
  var STAT_TICKET = { ouvert: "Ouvert", en_cours: "En cours", resolu: "Résolu" };
  var PRIO_T = { haute: "Haute", normale: "Normale", basse: "Basse" };
  var PRIO_RANG = { haute: 0, normale: 1, basse: 2 };
  var CATS_T = ["Produit", "Technique", "Juridique", "Marketing", "Commercial"];
  var SUIV_TACHE = { a_faire: "en_cours", en_cours: "fait", fait: "a_faire" };

  function admCharger() {
    if (ADM.fresh || ADM.busy) return;
    ADM.busy = true;
    Promise.all([db.rpc("admin_stats"), db.list("taches", {}), db.list("tickets", {})]).then(function (r) {
      ADM.stats = r[0]; ADM.taches = r[1]; ADM.tickets = r[2]; ADM.fresh = true; ADM.erreur = "";
    }, function (e) { ADM.erreur = e.message || String(e); }).then(function () {
      ADM.busy = false; if (S.route === "admin") render();
    });
  }
  function admRafraichir() { ADM.fresh = false; render(); }
  function admKpi(label, val, sub, tone) {
    return '<div class="adm-kpi ' + (tone || "") + '"><span class="adm-kpi-l">' + esc(label) + '</span><b class="adm-kpi-v">' + esc(String(val)) + '</b><span class="adm-kpi-s">' + esc(sub || "") + "</span></div>";
  }
  function admGraphe(serie) {
    var max = 1; serie.forEach(function (x) { if (x.documents > max) max = x.documents; });
    var W = 640, H = 180, n = serie.length, step = W / n, bw = step * 0.56, out = "";
    serie.forEach(function (x, i) {
      var h = x.documents ? Math.max(6, Math.round((x.documents / max) * 130)) : 3, xx = i * step + (step - bw) / 2;
      out += '<rect x="' + xx.toFixed(1) + '" y="' + (150 - h) + '" width="' + bw.toFixed(1) + '" height="' + h + '" rx="5" class="adm-bar"><title>' + esc(M.dateFr(x.jour)) + " : " + x.documents + " document(s)</title></rect>";
      if (i % 2 === 0 || i === n - 1) out += '<text x="' + (xx + bw / 2).toFixed(1) + '" y="172" class="adm-ax">' + esc(x.jour.slice(8)) + "</text>";
    });
    return '<svg viewBox="0 0 ' + W + " " + H + '" class="adm-chart" role="img" aria-label="Documents créés sur 14 jours"><line x1="0" x2="' + W + '" y1="150" y2="150" class="adm-base"/>' + out + "</svg>";
  }
  function admNomGarage(id, garages) { var g = garages.filter(function (x) { return x.id === id; })[0]; return g ? g.nom : "Garage supprimé"; }
  function admTachesFiltrees() {
    var f = ADM.tacheFiltre;
    return ADM.taches.filter(function (t) { return f === "tout" || t.statut === f; }).sort(function (a, b) {
      return (a.statut === "fait") - (b.statut === "fait") || PRIO_RANG[a.priorite] - PRIO_RANG[b.priorite] || String(a.echeance || "9999").localeCompare(String(b.echeance || "9999"));
    });
  }
  function admTicketsFiltres() {
    var f = ADM.filtre;
    return ADM.tickets.filter(function (t) { return f === "tous" || t.statut === f; }).sort(function (a, b) { return String(b.cree_le).localeCompare(String(a.cree_le)); });
  }
  function admSegment(list, actif, action, labels) {
    return '<div class="adm-seg" role="group">' + list.map(function (k) {
      return '<button type="button" data-a="' + action + '" data-v="' + k + '" aria-pressed="' + (actif === k) + '">' + esc(labels[k] || k) + "</button>";
    }).join("") + "</div>";
  }
  function admTicketDetail(garages) {
    var t = ADM.tickets.filter(function (x) { return x.id === ADM.ticket; })[0];
    if (!t) return "";
    return '<div class="adm-detail"><div class="adm-card-h"><div><span class="adm-eyebrow">' + esc(admNomGarage(t.garage_id, garages)) + '</span><h3>' + esc(t.sujet) + '</h3></div><button class="btn ghost sm" type="button" data-a="adm-ticket-fermer" aria-label="Fermer">✕</button></div>' +
      (t.message ? '<p class="adm-msg">' + esc(t.message) + "</p>" : '<p class="muted small">Aucun détail fourni.</p>') +
      '<div class="adm-fields"><label for="tkRep">Réponse</label><textarea id="tkRep" rows="4" maxlength="3000" placeholder="Votre réponse au garage ou au motard">' + esc(t.reponse || "") + '</textarea>' +
      '<label for="tkStat">Statut</label><select id="tkStat">' + Object.keys(STAT_TICKET).map(function (k) { return '<option value="' + k + '"' + (k === t.statut ? " selected" : "") + ">" + STAT_TICKET[k] + "</option>"; }).join("") + '</select></div>' +
      '<div class="row end"><button class="btn primary" type="button" data-a="adm-ticket-save" data-id="' + t.id + '">Enregistrer</button></div></div>';
  }

  V.admin = function () {
    if (ADM.erreur) return head("Administration", "", "") + '<div class="card"><p style="margin:0">Impossible de charger le tableau de bord : ' + esc(ADM.erreur) + '</p><div class="row" style="margin-top:12px"><button class="btn" data-a="adm-refresh" type="button">Réessayer</button></div></div>';
    var s = ADM.stats;
    if (!s) return '<div class="loading">Chargement du tableau de bord…</div>';
    var garages = s.garages_liste || [];
    var pct = s.taches_total ? Math.round(100 * s.taches_faites / s.taches_total) : 0;
    var ouverts = ADM.tickets.filter(function (t) { return t.statut !== "resolu"; }).length;
    var banniere = S.g ? '<div class="adm-banner"><span>Vous consultez le garage <b>' + esc(S.g.nom) + "</b> en tant qu'administrateur.</span><button class=\"btn sm\" type=\"button\" data-a=\"adm-quitter\">Revenir à l'administration</button></div>" : "";
    var kpis = '<div class="adm-kpis">' +
      admKpi("Comptes", s.comptes, s.comptes_confirmes + " confirmés · " + s.connexions_7j + " connectés sur 7 j") +
      admKpi("Garages", s.garages, s.garages_actifs_30j + " actifs sur 30 j") +
      admKpi("Clients suivis", s.clients, s.motos + " motos enregistrées") +
      admKpi("Devis sur 30 j", s.devis_30j, s.factures_30j + " factures émises") +
      admKpi("Rendez-vous à venir", s.rdv_a_venir, "Tous garages confondus") +
      admKpi("Tickets ouverts", ouverts, ADM.tickets.length + " au total", ouverts ? "warn" : "") +
      admKpi("Avancement du site", pct + " %", s.taches_faites + " tâches sur " + s.taches_total, "accent") + "</div>";
    var taches = admTachesFiltrees();
    var listeTaches = taches.length ? taches.map(function (t) {
      return '<div class="adm-row' + (t.statut === "fait" ? " done" : "") + '"><button class="adm-check" type="button" data-a="adm-tache-statut" data-id="' + t.id + '" aria-label="Passer la tâche au statut suivant">' + (t.statut === "fait" ? "✓" : t.statut === "en_cours" ? "…" : "") + '</button><div class="grow"><div class="t">' + esc(t.titre) + '</div><div class="small muted">' + esc(t.categorie || "") + (t.echeance ? " · échéance " + esc(M.dateFr(t.echeance)) : "") + (t.details ? " · " + esc(t.details) : "") + "</div></div>" +
        '<span class="adm-prio p-' + esc(t.priorite) + '">' + PRIO_T[t.priorite] + '</span><span class="chip ' + (t.statut === "fait" ? "ok" : t.statut === "en_cours" ? "info" : "") + '">' + STAT_TACHE[t.statut] + '</span><button class="btn ghost sm" type="button" data-a="adm-tache-del" data-id="' + t.id + '" aria-label="Supprimer la tâche">✕</button></div>';
    }).join("") : '<p class="muted small" style="margin:8px 0 0">Aucune tâche dans cette vue.</p>';
    var tickets = admTicketsFiltres();
    var listeTickets = tickets.length ? tickets.map(function (t) {
      return '<button type="button" class="adm-ticket' + (ADM.ticket === t.id ? " cur" : "") + '" data-a="adm-ticket-ouvrir" data-id="' + t.id + '"><span class="grow"><span class="t">' + esc(t.sujet) + '</span><span class="small muted">' + esc(admNomGarage(t.garage_id, garages)) + " · " + esc(M.dateFr(String(t.cree_le).slice(0, 10))) + '</span></span><span class="chip ' + (t.statut === "resolu" ? "ok" : t.statut === "en_cours" ? "info" : "warn") + '">' + STAT_TICKET[t.statut] + "</span>" + (t.origine === "motard" ? '<span class="chip">Motard</span>' : "") + "</button>";
    }).join("") : '<p class="muted small" style="margin:8px 0 0">Aucun ticket dans cette vue.</p>';
    var lignesGarages = garages.length ? garages.map(function (g) {
      return '<tr><td><b>' + esc(g.nom) + '</b><div class="small muted">' + esc(g.ville || "") + '</div></td><td class="num">' + g.clients + '</td><td class="num">' + g.documents + '</td><td class="small muted">' + esc(M.dateFr(String(g.cree_le).slice(0, 10))) + '</td><td class="r"><button class="btn sm" type="button" data-a="adm-ouvrir" data-id="' + g.id + '">Ouvrir</button></td></tr>';
    }).join("") : '<tr><td colspan="5" class="muted">Aucun garage pour le moment.</td></tr>';
    return head("Administration", "Vue d'ensemble de Motavia : comptes, garages, activité et chantier du site.", '<button class="btn" type="button" data-a="adm-refresh">Actualiser</button>') +
      banniere + kpis +
      '<div class="adm-grid"><section class="card adm-card"><div class="adm-card-h"><div><h2>Activité</h2><p class="muted small" style="margin:2px 0 0">Documents créés sur les 14 derniers jours</p></div></div>' + admGraphe(s.activite_14j) + "</section>" +
      '<section class="card adm-card"><div class="adm-card-h"><div><h2>Chantier du site</h2><p class="muted small" style="margin:2px 0 0">' + s.taches_faites + " terminée(s) sur " + s.taches_total + '</p></div><b class="adm-pct">' + pct + ' %</b></div><div class="adm-bar-prog"><span style="width:' + pct + '%"></span></div>' +
        '<form class="adm-form" id="tacheForm"><input id="tTitre" required maxlength="160" placeholder="Nouvelle tâche" aria-label="Titre de la tâche"><select id="tCat" aria-label="Catégorie">' + CATS_T.map(function (c) { return "<option>" + c + "</option>"; }).join("") + '</select><select id="tPrio" aria-label="Priorité"><option value="haute">Haute</option><option value="normale" selected>Normale</option><option value="basse">Basse</option></select><input type="date" id="tEch" aria-label="Échéance"><button class="btn primary" type="submit">Ajouter</button></form>' +
        admSegment(["tout", "a_faire", "en_cours", "fait"], ADM.tacheFiltre, "adm-tache-filtre", { tout: "Toutes", a_faire: "À faire", en_cours: "En cours", fait: "Faites" }) +
        '<div class="adm-list">' + listeTaches + "</div></section>" +
      '<section class="card adm-card adm-wide"><div class="adm-card-h"><div><h2>Tickets</h2><p class="muted small" style="margin:2px 0 0">Demandes des garages et signalements des motards</p></div></div>' +
        admSegment(["ouvert", "en_cours", "resolu", "tous"], ADM.filtre, "adm-ticket-filtre", { ouvert: "Ouverts", en_cours: "En cours", resolu: "Résolus", tous: "Tous" }) +
        '<div class="adm-split"><div class="adm-list">' + listeTickets + "</div>" + (ADM.ticket ? admTicketDetail(garages) : '<div class="adm-empty muted small">Sélectionnez un ticket pour le lire et y répondre.</div>') + "</div></section>" +
      '<section class="card adm-card adm-wide"><div class="adm-card-h"><div><h2>Garages</h2><p class="muted small" style="margin:2px 0 0">' + garages.length + ' garage(s) inscrit(s). Ouvrir un garage permet de le consulter et de le modifier.</p></div></div>' +
        '<form class="adm-form adm-form-garage" id="garageForm"><input id="gNom" required maxlength="120" placeholder="Nom du garage, par exemple Moto Passion Béziers" aria-label="Nom du nouveau garage"><button class="btn primary" type="submit">Créer et ouvrir</button></form>' +
        '<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Garage</th><th class="num">Clients</th><th class="num">Documents</th><th>Créé le</th><th class="r"></th></tr></thead><tbody>' + lignesGarages + "</tbody></table></div></section></div>";
  };
  V.admin.after = function () {
    var fg = document.getElementById("garageForm");
    if (fg) fg.addEventListener("submit", function (e) {
      e.preventDefault();
      var nom = document.getElementById("gNom").value.trim(); if (!nom) return;
      act(async function () {
        var id = await db.rpc("admin_creer_garage", { p_nom: nom });
        try { localStorage.setItem("motavia-admin-garage", id); } catch (err) {}
        ADM.fresh = false; await loadAll(); S.route = "tableau"; location.hash = "tableau"; render();
        toast("Garage créé : " + nom + ". Complétez ses informations dans Réglages.");
      });
    });
    var f = document.getElementById("tacheForm");
    if (f) f.addEventListener("submit", function (e) {
      e.preventDefault();
      var titre = document.getElementById("tTitre").value.trim(); if (!titre) return;
      act(async function () {
        await db.insert("taches", { titre: titre, categorie: document.getElementById("tCat").value, priorite: document.getElementById("tPrio").value, echeance: document.getElementById("tEch").value || null, statut: "a_faire" });
        toast("Tâche ajoutée."); admRafraichir();
      });
    });
  };

  /* Actions de l'espace administrateur */
  Object.assign(ACTIONS, {
    "adm-refresh": function () { admRafraichir(); },
    "adm-ouvrir": async function (id) {
      try { localStorage.setItem("motavia-admin-garage", id); } catch (e) {}
      await loadAll(); S.route = "tableau"; location.hash = "tableau"; render(); toast("Garage ouvert : " + (S.g ? S.g.nom : ""));
    },
    "adm-quitter": async function () {
      try { localStorage.removeItem("motavia-admin-garage"); } catch (e) {}
      await loadAll(); S.route = "admin"; location.hash = "admin"; render();
    },
    "adm-tache-filtre": function (v) { ADM.tacheFiltre = v; render(); },
    "adm-ticket-filtre": function (v) { ADM.filtre = v; render(); },
    "adm-tache-statut": async function (id) {
      var t = ADM.taches.filter(function (x) { return x.id === id; })[0]; if (!t) return;
      var suiv = SUIV_TACHE[t.statut];
      await db.update("taches", id, { statut: suiv, termine_le: suiv === "fait" ? new Date().toISOString() : null });
      admRafraichir();
    },
    "adm-tache-del": async function (id) {
      if (!(await confirmer("Supprimer la tâche ?", "Cette tâche disparaîtra de la liste.", "Supprimer", true))) return;
      await db.remove("taches", id); admRafraichir();
    },
    "adm-ticket-ouvrir": function (id) { ADM.ticket = id; render(); },
    "adm-ticket-fermer": function () { ADM.ticket = null; render(); },
    "adm-ticket-save": async function (id) {
      var rep = document.getElementById("tkRep").value.trim(), st = document.getElementById("tkStat").value;
      await db.update("tickets", id, { reponse: rep || null, statut: st, maj_le: new Date().toISOString() });
      toast("Ticket mis à jour."); ADM.ticket = null; admRafraichir();
    }
  });

  /* Support côté garage : ouvrir un ticket depuis Réglages > Compte */
  function supportHTML() {
    return '<section class="card stack" id="support"><div class="adm-card-h"><div><h2>Support Motavia</h2><p class="muted small" style="margin:2px 0 0">Un souci ou une question ? Écrivez-nous ici.</p></div></div>' +
      '<form class="stack" id="ticketForm"><div><label for="tkSujet">Sujet</label><input id="tkSujet" required maxlength="160" placeholder="Ex. Je n\'arrive pas à envoyer un devis"></div><div><label for="tkMsg">Détails</label><textarea id="tkMsg" rows="3" maxlength="2000"></textarea></div><div class="row end"><button class="btn primary" type="submit">Envoyer</button></div></form>' +
      '<div id="tkMesTickets" class="adm-list"></div></section>';
  }
  async function supportInit() {
    var f = document.getElementById("ticketForm"); if (!f || !S.g) return;
    var gid = S.g.id;
    async function liste() {
      var box = document.getElementById("tkMesTickets"); if (!box) return;
      var rows = await db.list("tickets", { garage_id: gid });
      rows.sort(function (a, b) { return String(b.cree_le || b.created_at).localeCompare(String(a.cree_le || a.created_at)); });
      box.innerHTML = rows.length ? rows.map(function (t) {
        return '<div class="item"><div class="grow"><div class="t">' + esc(t.sujet) + '</div>' + (t.reponse ? '<div class="small" style="margin-top:4px"><b>Réponse Motavia :</b> ' + esc(t.reponse) + "</div>" : "") + '</div><span class="chip ' + (t.statut === "resolu" ? "ok" : t.statut === "en_cours" ? "info" : "warn") + '">' + STAT_TICKET[t.statut] + "</span></div>";
      }).join("") : '<p class="muted small" style="margin:0">Aucun ticket envoyé pour le moment.</p>';
    }
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var sujet = document.getElementById("tkSujet").value.trim(), msg = document.getElementById("tkMsg").value.trim();
      if (!sujet) return;
      act(async function () {
        await db.insert("tickets", { garage_id: gid, sujet: sujet, message: msg || null, origine: "garage", statut: "ouvert" });
        f.reset(); toast("Ticket envoyé. Nous revenons vers vous rapidement."); liste();
      });
    });
    liste();
  }

  db.auth.onChange(function (ev) {
    if (ev === "PASSWORD_RECOVERY") setTimeout(function () { ACTIONS.mdp(); }, 300);
  });
  (async function () {
    try {
      S.user = await db.auth.user();
      if (S.user) await demarrer(); else authView("login");
    } catch (e) { root.innerHTML = '<div class="loading">' + esc(e.message) + "</div>"; }
  })();
})();
