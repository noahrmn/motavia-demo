/* Motavia · couche de données.
   Deux moteurs avec la même interface :
   - « supabase » : base en ligne, comptes, accès depuis tous les appareils (version pilote réelle) ;
   - « local » : tout dans le navigateur, pour présenter ou essayer sans rien installer. */
(function () {
  "use strict";
  var cfg = window.MOTAVIA_CONFIG || {};
  var online = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

  function err(e) {
    var m = (e && (e.message || e.error_description || e.msg)) || String(e);
    var fr = {
      "Invalid login credentials": "E-mail ou mot de passe incorrect.",
      "User already registered": "Un compte existe déjà avec cet e-mail.",
      "Email not confirmed": "Confirmez d'abord votre adresse e-mail (lien reçu par e-mail).",
      "Password should be at least 6 characters.": "Le mot de passe doit faire au moins 6 caractères.",
      "Signups not allowed for this instance": "Les inscriptions sont fermées. Demandez un accès à Motavia.",
      "Failed to fetch": "Connexion impossible. Vérifiez votre accès à Internet."
    };
    return new Error(fr[m] || m);
  }

  /* ---------------- Moteur Supabase ---------------- */
  function supabaseDB() {
    var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    function chk(r) { if (r.error) throw err(r.error); return r.data; }
    return {
      mode: "supabase",
      auth: {
        user: async function () { var r = await sb.auth.getSession(); return r.data.session ? r.data.session.user : null; },
        signIn: async function (email, pw) { return chk(await sb.auth.signInWithPassword({ email: email, password: pw })).user; },
        signUp: async function (email, pw) {
          var d = chk(await sb.auth.signUp({ email: email, password: pw, options: { emailRedirectTo: location.href.split("#")[0] } }));
          return { user: d.session ? d.user : null, confirm: !d.session };
        },
        signOut: async function () { await sb.auth.signOut(); },
        reset: async function (email) { chk(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split("#")[0] })); },
        setPassword: async function (pw) { chk(await sb.auth.updateUser({ password: pw })); },
        onChange: function (cb) { sb.auth.onAuthStateChange(function (ev) { cb(ev); }); }
      },
      list: async function (table, eq) {
        var q = sb.from(table).select("*");
        Object.keys(eq || {}).forEach(function (k) { q = q.eq(k, eq[k]); });
        return chk(await q.range(0, 9999));
      },
      insert: async function (table, row) { return chk(await sb.from(table).insert(row).select().single()); },
      update: async function (table, id, patch) { return chk(await sb.from(table).update(patch).eq("id", id).select().single()); },
      remove: async function (table, id) { chk(await sb.from(table).delete().eq("id", id)); },
      rpc: async function (name, args) { return chk(await sb.rpc(name, args)); },
      fn: async function (name, body) {
        var r = await sb.functions.invoke(name, { body: body });
        if (r.error) {
          var detail = "";
          try { detail = (await r.error.context.json()).erreur; } catch (e) {}
          throw new Error(detail || "Service d'envoi indisponible");
        }
        return r.data;
      }
    };
  }

  /* ---------------- Moteur local ---------------- */
  function localDB() {
    var KEY = "motavia-pilote-v1";
    var TABLES = ["garages", "garage_membres", "prestations", "clients", "motos", "documents", "interventions", "rdv", "travaux", "rappels"];
    var S;
    function load() {
      try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
      if (!S || !S.t) S = { t: {}, compteurs: {}, user: null };
      TABLES.forEach(function (t) { S.t[t] = S.t[t] || []; });
    }
    function save() {
      try { localStorage.setItem(KEY, JSON.stringify(S)); }
      catch (e) { throw new Error("Espace du navigateur plein : impossible d'enregistrer. Réduisez la taille du logo."); }
    }
    load();
    window.addEventListener("storage", function (e) { if (e.key === KEY) load(); });
    var uuid = function () { return crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }); };
    var today = function () { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
    var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
    var DEF = {
      garages: function () { return { couleur: "#D7262E", postes: 2, heure_ouverture: 8, heure_fermeture: 18, taux_tva: 20, taux_horaire: 60, validite_devis_jours: 30,
        conditions_paiement: "Paiement à réception de la facture, par carte, chèque ou espèces.",
        mentions_facture: "En cas de retard de paiement, des pénalités au taux de trois fois le taux d'intérêt légal sont exigibles. Pas d'escompte pour paiement anticipé.",
        mentions_devis: "Devis gratuit. Les pièces remplacées sont restituées sur demande.",
        rappel_delai_mois: 12, rappel_avance_jours: 30,
        rappel_sujet: "Entretien de votre {moto} : c'est bientôt le moment",
        rappel_texte: "Bonjour {prenom},\n\nD'après votre dossier, l'entretien de votre {moto} arrive à échéance ({echeance}).\nRépondez à ce message ou appelez-nous au {telephone} pour prendre rendez-vous.\nVous pouvez aussi demander un créneau en ligne : {lien}\n\nÀ bientôt,\n{garage}" }; },
      prestations: function () { return { prix_ht: 0, ordre: 0, actif: true }; },
      clients: function () { return { consentement_rappels: false, token: uuid() }; },
      motos: function () { return { km: 0 }; },
      documents: function () { return { date: today(), lignes: [], taux_tva: 20, total_ht: 0, total_tva: 0, total_ttc: 0, statut: "brouillon" }; },
      interventions: function () { return { date: today(), preuve: "v" }; },
      rdv: function () { return { duree_min: 60, poste: 1, statut: "confirme" }; },
      travaux: function () { return { etape: 0, termine: false }; },
      rappels: function () { return { envoye_le: new Date().toISOString(), canal: "email", statut: "envoye" }; }
    };
    function find(t, id) { return S.t[t].filter(function (r) { return r.id === id; })[0]; }
    function ins(t, row) {
      var r = Object.assign({ id: uuid(), created_at: new Date().toISOString() }, DEF[t] ? DEF[t]() : {}, row);
      if (t === "documents" && !r.numero) {
        var a = Number(String(r.date).slice(0, 4)), k = r.garage_id + "|" + r.type + "|" + a;
        S.compteurs[k] = (S.compteurs[k] || 0) + 1;
        r.numero = (r.type === "facture" ? "F" : "D") + "-" + a + "-" + String(S.compteurs[k]).padStart(4, "0");
      }
      S.t[t].push(r); return r;
    }
    function cascade(t, id) {
      var rules = {
        clients: [["motos", "client_id", "del"], ["rdv", "client_id", "del"], ["travaux", "client_id", "del"], ["rappels", "client_id", "del"], ["documents", "client_id", "null"]],
        motos: [["interventions", "moto_id", "del"], ["rappels", "moto_id", "del"], ["documents", "moto_id", "null"], ["rdv", "moto_id", "null"], ["travaux", "moto_id", "null"]]
      }[t] || [];
      rules.forEach(function (r) {
        S.t[r[0]].slice().forEach(function (row) {
          if (row[r[1]] !== id) return;
          if (r[2] === "null") row[r[1]] = null;
          else { S.t[r[0]].splice(S.t[r[0]].indexOf(row), 1); cascade(r[0], row.id); }
        });
      });
    }
    function client(tok) { var c = S.t.clients.filter(function (x) { return x.token === tok; })[0]; if (!c) throw new Error("Lien invalide"); return c; }
    var RPC = {
      creer_garage: function (a) {
        var m = S.t.garage_membres.filter(function (x) { return x.user_id === S.user.id; })[0];
        if (m) return m.garage_id;
        var g = ins("garages", { nom: (a.p_nom || "").trim() || "Mon garage" });
        S.t.garage_membres.push({ garage_id: g.id, user_id: S.user.id, role: "admin" });
        [["Vidange et filtre à huile", 75], ["Plaquettes de frein avant (paire, pose comprise)", 62], ["Pneu avant, montage et équilibrage", 107],
         ["Pneu arrière, montage et équilibrage", 135], ["Kit chaîne complet", 138], ["Révision complète", 158], ["Main-d'œuvre (1 heure)", 60]]
          .forEach(function (p, i) { ins("prestations", { garage_id: g.id, libelle: p[0], prix_ht: p[1], ordre: i + 1 }); });
        return g.id;
      },
      motard_dossier: function (a) {
        var c = S.t.clients.filter(function (x) { return x.token === a.p_token; })[0]; if (!c) return null;
        var g = find("garages", c.garage_id), now = today();
        return {
          client: { nom: c.nom, email: c.email, telephone: c.telephone },
          garage: { nom: g.nom, logo: g.logo, couleur: g.couleur, adresse: g.adresse, code_postal: g.code_postal, ville: g.ville, telephone: g.telephone, email: g.email, horaires: g.horaires, site_web: g.site_web },
          motos: S.t.motos.filter(function (m) { return m.client_id === c.id; }).map(function (m) {
            return { id: m.id, marque: m.marque, modele: m.modele, annee: m.annee, plaque: m.plaque, km: m.km, prochain_entretien: m.prochain_entretien, prochain_entretien_km: m.prochain_entretien_km,
              interventions: S.t.interventions.filter(function (i) { return i.moto_id === m.id; }).sort(function (x, y) { return x.date < y.date ? 1 : x.date > y.date ? -1 : (x.created_at < y.created_at ? 1 : -1); })
                .map(function (i) { return { date: i.date, km: i.km, titre: i.titre, details: i.details, montant_ttc: i.montant_ttc, preuve: i.preuve }; }) };
          }),
          documents: S.t.documents.filter(function (d) { return d.client_id === c.id && d.statut !== "brouillon"; }).sort(function (x, y) { return x.date < y.date ? 1 : -1; }),
          travaux: S.t.travaux.filter(function (t) { return t.client_id === c.id && !t.termine; }),
          rdv: S.t.rdv.filter(function (v) { return v.client_id === c.id && (v.statut === "demande" || v.statut === "confirme") && String(v.debut || v.date_souhaitee) >= now; })
        };
      },
      motard_repondre_devis: function (a) {
        var c = client(a.p_token), d = find("documents", a.p_document);
        if (!d || d.client_id !== c.id || d.type !== "devis" || d.statut !== "envoye") return false;
        d.statut = a.p_accepte ? "accepte" : "refuse"; d.repondu_le = new Date().toISOString(); return true;
      },
      motard_demander_rdv: function (a) {
        var c = client(a.p_token);
        if (a.p_date < today()) throw new Error("La date doit être à venir");
        if (S.t.rdv.filter(function (v) { return v.client_id === c.id && v.statut === "demande"; }).length >= 3) throw new Error("Vous avez déjà des demandes en attente. Le garage va vous recontacter.");
        var m = find("motos", a.p_moto);
        ins("rdv", { garage_id: c.garage_id, client_id: c.id, moto_id: m && m.client_id === c.id ? m.id : null, date_souhaitee: a.p_date, motif: String(a.p_motif || "").slice(0, 300), statut: "demande" });
        return true;
      },
      motard_maj_km: function (a) {
        var c = client(a.p_token), m = find("motos", a.p_moto);
        if (!m || m.client_id !== c.id || !(a.p_km > m.km) || a.p_km >= 1e6) return false; m.km = a.p_km; return true;
      },
      motard_ajouter_entretien: function (a) {
        var c = client(a.p_token), m = find("motos", a.p_moto);
        if (!m || m.client_id !== c.id) throw new Error("Moto introuvable");
        if (!String(a.p_titre || "").trim()) throw new Error("Indiquez ce qui a été fait");
        ins("interventions", { garage_id: c.garage_id, moto_id: m.id, date: a.p_date || today(), km: a.p_km, titre: String(a.p_titre).slice(0, 200), montant_ttc: a.p_montant, preuve: "d" });
        if (a.p_km && a.p_km > m.km && a.p_km < 1e6) m.km = a.p_km;
        return true;
      }
    };
    function mine(t, r) {
      if (t === "garage_membres") return r.user_id === (S.user && S.user.id);
      var gids = S.t.garage_membres.filter(function (m) { return S.user && m.user_id === S.user.id; }).map(function (m) { return m.garage_id; });
      return gids.indexOf(t === "garages" ? r.id : r.garage_id) >= 0;
    }
    var tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
    return {
      mode: "local",
      auth: {
        user: async function () { return S.user; },
        signIn: async function (email) { S.user = { id: "local-" + String(email).toLowerCase(), email: email }; save(); return S.user; },
        signUp: async function (email) { S.user = { id: "local-" + String(email).toLowerCase(), email: email }; save(); return { user: S.user, confirm: false }; },
        signOut: async function () { S.user = null; save(); },
        reset: async function () { throw new Error("En mode démo local, il n'y a pas de mot de passe : reconnectez-vous avec le même e-mail."); },
        setPassword: async function () {},
        onChange: function () {}
      },
      list: async function (t, eq) { await tick(); return clone(S.t[t].filter(function (r) { return mine(t, r) && Object.keys(eq || {}).every(function (k) { return r[k] === eq[k]; }); })); },
      insert: async function (t, row) { await tick(); if (t !== "garages" && !mine(t, row)) throw new Error("Accès refusé"); var r = ins(t, clone(row)); save(); return clone(r); },
      update: async function (t, id, patch) {
        await tick(); var r = find(t, id); if (!r || !mine(t, r)) throw new Error("Introuvable");
        if (t === "documents" && r.type === "facture") {
          var bad = ["numero", "lignes", "total_ttc", "total_ht", "client_nom", "date", "type"].some(function (k) { return k in patch && JSON.stringify(patch[k]) !== JSON.stringify(r[k]); });
          if (bad) throw new Error("Une facture émise ne peut pas être modifiée.");
        }
        Object.assign(r, clone(patch)); save(); return clone(r);
      },
      remove: async function (t, id) {
        await tick(); var r = find(t, id); if (!r || !mine(t, r)) return;
        if (t === "documents" && r.type === "facture") throw new Error("Une facture émise ne peut pas être supprimée. Faites un avoir.");
        S.t[t].splice(S.t[t].indexOf(r), 1); cascade(t, id); save();
      },
      rpc: async function (name, args) { await tick(); load(); var r = RPC[name](args || {}); save(); return clone(r); },
      fn: async function () { throw new Error("En mode démo local, les e-mails ne partent pas automatiquement."); },
      reset: function () { localStorage.removeItem(KEY); load(); }
    };
  }

  window.MotaviaDB = online && window.supabase ? supabaseDB() : localDB();
  window.MotaviaDB.online = online;
})();
