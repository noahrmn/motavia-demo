-- Motavia · version pilote
-- Base de données Supabase : à coller dans Supabase > SQL Editor > New query, puis « Run ».
-- Le script peut être relancé sans risque : il ne supprime aucune donnée.

create extension if not exists pgcrypto;

-- ============================================================
-- Tables
-- ============================================================

create table if not exists public.garages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  nom text not null,
  logo text,                                   -- image en data URL (redimensionnée côté navigateur)
  couleur text not null default '#D7262E',
  adresse text, code_postal text, ville text,
  telephone text, email text, site_web text,
  horaires text,
  postes int not null default 2 check (postes between 1 and 6),
  heure_ouverture int not null default 8 check (heure_ouverture between 0 and 23),
  heure_fermeture int not null default 18 check (heure_fermeture between 1 and 24),
  -- Facturation
  raison_sociale text, forme_juridique text, siret text, tva_intra text, rcs text,
  taux_tva numeric not null default 20,
  taux_horaire numeric not null default 60,
  validite_devis_jours int not null default 30,
  conditions_paiement text not null default 'Paiement à réception de la facture, par carte, chèque ou espèces.',
  mentions_facture text not null default 'En cas de retard de paiement, des pénalités au taux de trois fois le taux d''intérêt légal sont exigibles. Pas d''escompte pour paiement anticipé.',
  mentions_devis text not null default 'Devis gratuit. Les pièces remplacées sont restituées sur demande.',
  -- Rappels d'entretien
  rappel_delai_mois int not null default 12 check (rappel_delai_mois between 1 and 36),
  rappel_avance_jours int not null default 30 check (rappel_avance_jours between 0 and 120),
  rappel_sujet text not null default 'Entretien de votre {moto} : c''est bientôt le moment',
  rappel_texte text not null default 'Bonjour {prenom},

D''après votre dossier, l''entretien de votre {moto} arrive à échéance ({echeance}).
Répondez à ce message ou appelez-nous au {telephone} pour prendre rendez-vous.
Vous pouvez aussi demander un créneau en ligne : {lien}

À bientôt,
{garage}'
);

-- Colonnes ajoutées après la première version (sans effet si elles existent déjà)
alter table public.garages add column if not exists prestations_ok boolean not null default false;

create table if not exists public.garage_membres (
  garage_id uuid not null references public.garages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'admin',
  primary key (garage_id, user_id)
);

create table if not exists public.prestations (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  libelle text not null,
  prix_ht numeric not null default 0,
  ordre int not null default 0,
  actif boolean not null default true
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  created_at timestamptz not null default now(),
  nom text not null,
  telephone text, email text, adresse text, notes text,
  consentement_rappels boolean not null default false,
  token uuid not null unique default gen_random_uuid()   -- lien privé de l'espace motard
);

create table if not exists public.motos (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  created_at timestamptz not null default now(),
  marque text not null, modele text, annee int, plaque text, vin text,
  km int not null default 0,
  prochain_entretien date,
  prochain_entretien_km int
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  created_at timestamptz not null default now(),
  type text not null check (type in ('devis', 'facture')),
  numero text,
  date date not null default current_date,
  client_id uuid references public.clients(id) on delete set null,
  moto_id uuid references public.motos(id) on delete set null,
  client_nom text, client_adresse text, moto_libelle text,   -- copie figée pour l'archive
  lignes jsonb not null default '[]'::jsonb,                 -- [{libelle, qte, pu_ht}]
  taux_tva numeric not null default 20,
  total_ht numeric not null default 0,
  total_tva numeric not null default 0,
  total_ttc numeric not null default 0,
  statut text not null default 'brouillon'
    check (statut in ('brouillon', 'envoye', 'accepte', 'refuse', 'atelier', 'facture', 'emise', 'payee')),
  devis_id uuid references public.documents(id) on delete set null,
  notes text,
  envoye_le timestamptz, repondu_le timestamptz, paye_le timestamptz
);

create table if not exists public.interventions (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  moto_id uuid not null references public.motos(id) on delete cascade,
  created_at timestamptz not null default now(),
  date date not null default current_date,
  km int,
  titre text not null,
  details text,
  montant_ttc numeric,
  preuve text not null default 'v' check (preuve in ('v', 'f', 'd')),  -- v validé garage, f facture jointe, d déclaré motard
  document_id uuid references public.documents(id) on delete set null
);

create table if not exists public.rdv (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  moto_id uuid references public.motos(id) on delete set null,
  created_at timestamptz not null default now(),
  debut timestamptz,              -- vide tant qu'une demande du motard n'a pas d'horaire
  date_souhaitee date,
  duree_min int not null default 60,
  poste int not null default 1,
  motif text,
  message text,
  statut text not null default 'confirme' check (statut in ('demande', 'confirme', 'arrive', 'termine', 'annule'))
);

create table if not exists public.travaux (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  moto_id uuid references public.motos(id) on delete set null,
  created_at timestamptz not null default now(),
  titre text not null,
  etape int not null default 0 check (etape between 0 and 3),
  devis_id uuid references public.documents(id) on delete set null,
  termine boolean not null default false
);

create table if not exists public.rappels (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  moto_id uuid references public.motos(id) on delete cascade,
  envoye_le timestamptz not null default now(),
  canal text not null default 'email',
  statut text not null default 'envoye',
  erreur text
);

create table if not exists public.compteurs (
  garage_id uuid not null references public.garages(id) on delete cascade,
  type text not null,
  annee int not null,
  valeur int not null default 0,
  primary key (garage_id, type, annee)
);

create index if not exists clients_garage on public.clients(garage_id);
create index if not exists motos_client on public.motos(client_id);
create index if not exists interventions_moto on public.interventions(moto_id);
create index if not exists documents_garage on public.documents(garage_id);
create index if not exists rdv_garage_debut on public.rdv(garage_id, debut);
create index if not exists travaux_garage on public.travaux(garage_id);

-- ============================================================
-- Fonctions utilitaires
-- ============================================================

create or replace function public.est_membre(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.garage_membres where garage_id = g and user_id = auth.uid());
$$;

-- Numérotation continue des devis et factures, par garage et par année (obligation légale pour les factures).
create or replace function public.numeroter_document() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; a int := extract(year from coalesce(new.date, current_date))::int;
begin
  if new.numero is null or new.numero = '' then
    insert into public.compteurs (garage_id, type, annee, valeur) values (new.garage_id, new.type, a, 1)
      on conflict (garage_id, type, annee) do update set valeur = public.compteurs.valeur + 1
      returning valeur into n;
    new.numero := (case when new.type = 'facture' then 'F' else 'D' end) || '-' || a || '-' || lpad(n::text, 4, '0');
  end if;
  return new;
end $$;

drop trigger if exists documents_numero on public.documents;
create trigger documents_numero before insert on public.documents
  for each row execute function public.numeroter_document();

-- Une facture émise ne se modifie plus et ne se supprime pas (seul le passage à « payée » est permis).
create or replace function public.proteger_facture() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.type = 'facture' then raise exception 'Une facture émise ne peut pas être supprimée. Faites un avoir.'; end if;
    return old;
  end if;
  if old.type = 'facture' and (
       new.numero is distinct from old.numero or new.lignes is distinct from old.lignes
    or new.total_ttc is distinct from old.total_ttc or new.total_ht is distinct from old.total_ht
    or new.client_nom is distinct from old.client_nom or new.date is distinct from old.date
    or new.type is distinct from old.type) then
    raise exception 'Une facture émise ne peut pas être modifiée.';
  end if;
  return new;
end $$;

drop trigger if exists documents_protection on public.documents;
create trigger documents_protection before update or delete on public.documents
  for each row execute function public.proteger_facture();

-- Création du garage par le premier utilisateur (un garage par compte).
create or replace function public.creer_garage(p_nom text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select garage_id into g from public.garage_membres where user_id = auth.uid() limit 1;
  if g is not null then return g; end if;
  insert into public.garages (nom) values (coalesce(nullif(trim(p_nom), ''), 'Mon garage')) returning id into g;
  insert into public.garage_membres (garage_id, user_id) values (g, auth.uid());
  insert into public.prestations (garage_id, libelle, prix_ht, ordre) values
    (g, 'Vidange et filtre à huile', 75, 1),
    (g, 'Plaquettes de frein avant (paire, pose comprise)', 62, 2),
    (g, 'Pneu avant, montage et équilibrage', 107, 3),
    (g, 'Pneu arrière, montage et équilibrage', 135, 4),
    (g, 'Kit chaîne complet', 138, 5),
    (g, 'Révision complète', 158, 6),
    (g, 'Main-d''œuvre (1 heure)', 60, 7);
  return g;
end $$;

-- ============================================================
-- Sécurité : chaque garage ne voit que ses propres données
-- ============================================================

alter table public.garages enable row level security;
alter table public.garage_membres enable row level security;
alter table public.prestations enable row level security;
alter table public.clients enable row level security;
alter table public.motos enable row level security;
alter table public.documents enable row level security;
alter table public.interventions enable row level security;
alter table public.rdv enable row level security;
alter table public.travaux enable row level security;
alter table public.rappels enable row level security;
alter table public.compteurs enable row level security;

drop policy if exists garages_rw on public.garages;
create policy garages_rw on public.garages for all to authenticated
  using (public.est_membre(id)) with check (public.est_membre(id));

drop policy if exists membres_lecture on public.garage_membres;
create policy membres_lecture on public.garage_membres for select to authenticated
  using (user_id = auth.uid() or public.est_membre(garage_id));

do $$
declare t text;
begin
  foreach t in array array['prestations','clients','motos','documents','interventions','rdv','travaux','rappels'] loop
    execute format('drop policy if exists %I on public.%I', t || '_rw', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.est_membre(garage_id)) with check (public.est_membre(garage_id))', t || '_rw', t);
  end loop;
end $$;
-- compteurs : aucun accès direct (seul le déclencheur de numérotation y écrit).

-- ============================================================
-- Espace motard : accès par lien privé (jeton), sans compte
-- ============================================================

create or replace function public.motard_client(p_token uuid) returns public.clients
language sql stable security definer set search_path = public as $$
  select * from public.clients where token = p_token;
$$;

create or replace function public.motard_dossier(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.clients; r jsonb;
begin
  c := public.motard_client(p_token);
  if c.id is null then return null; end if;
  select jsonb_build_object(
    'client', jsonb_build_object('nom', c.nom, 'email', c.email, 'telephone', c.telephone),
    'garage', (select jsonb_build_object('nom', g.nom, 'logo', g.logo, 'couleur', g.couleur, 'adresse', g.adresse,
                 'code_postal', g.code_postal, 'ville', g.ville, 'telephone', g.telephone, 'email', g.email,
                 'horaires', g.horaires, 'site_web', g.site_web) from public.garages g where g.id = c.garage_id),
    'motos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'marque', m.marque, 'modele', m.modele, 'annee', m.annee, 'plaque', m.plaque, 'km', m.km,
        'prochain_entretien', m.prochain_entretien, 'prochain_entretien_km', m.prochain_entretien_km,
        'interventions', coalesce((select jsonb_agg(jsonb_build_object('date', i.date, 'km', i.km, 'titre', i.titre,
            'details', i.details, 'montant_ttc', i.montant_ttc, 'preuve', i.preuve) order by i.date desc, i.created_at desc)
          from public.interventions i where i.moto_id = m.id), '[]'::jsonb)
      ) order by m.created_at) from public.motos m where m.client_id = c.id), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'type', d.type, 'numero', d.numero, 'date', d.date,
        'moto_libelle', d.moto_libelle, 'lignes', d.lignes, 'taux_tva', d.taux_tva, 'total_ht', d.total_ht,
        'total_tva', d.total_tva, 'total_ttc', d.total_ttc, 'statut', d.statut) order by d.date desc, d.created_at desc)
      from public.documents d where d.client_id = c.id and d.statut <> 'brouillon'), '[]'::jsonb),
    'travaux', coalesce((select jsonb_agg(jsonb_build_object('titre', t.titre, 'etape', t.etape, 'moto_id', t.moto_id) order by t.created_at)
      from public.travaux t where t.client_id = c.id and not t.termine), '[]'::jsonb),
    'rdv', coalesce((select jsonb_agg(jsonb_build_object('debut', v.debut, 'date_souhaitee', v.date_souhaitee, 'motif', v.motif,
        'statut', v.statut, 'moto_id', v.moto_id) order by coalesce(v.debut, v.date_souhaitee::timestamptz))
      from public.rdv v where v.client_id = c.id and v.statut in ('demande', 'confirme')
        and coalesce(v.debut, v.date_souhaitee::timestamptz) >= current_date), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public.motard_repondre_devis(p_token uuid, p_document uuid, p_accepte boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.clients;
begin
  c := public.motard_client(p_token);
  if c.id is null then raise exception 'Lien invalide'; end if;
  update public.documents set statut = case when p_accepte then 'accepte' else 'refuse' end, repondu_le = now()
    where id = p_document and client_id = c.id and type = 'devis' and statut = 'envoye';
  return found;
end $$;

create or replace function public.motard_demander_rdv(p_token uuid, p_moto uuid, p_date date, p_motif text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.clients;
begin
  c := public.motard_client(p_token);
  if c.id is null then raise exception 'Lien invalide'; end if;
  if p_date < current_date then raise exception 'La date doit être à venir'; end if;
  if (select count(*) from public.rdv where client_id = c.id and statut = 'demande') >= 3 then
    raise exception 'Vous avez déjà des demandes en attente. Le garage va vous recontacter.';
  end if;
  insert into public.rdv (garage_id, client_id, moto_id, date_souhaitee, motif, statut)
  values (c.garage_id, c.id, (select id from public.motos where id = p_moto and client_id = c.id), p_date, left(p_motif, 300), 'demande');
  return true;
end $$;

create or replace function public.motard_maj_km(p_token uuid, p_moto uuid, p_km int) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.clients;
begin
  c := public.motard_client(p_token);
  if c.id is null then raise exception 'Lien invalide'; end if;
  update public.motos set km = p_km where id = p_moto and client_id = c.id and p_km > km and p_km < 1000000;
  return found;
end $$;

create or replace function public.motard_ajouter_entretien(p_token uuid, p_moto uuid, p_date date, p_km int, p_titre text, p_montant numeric) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.clients; m public.motos;
begin
  c := public.motard_client(p_token);
  if c.id is null then raise exception 'Lien invalide'; end if;
  select * into m from public.motos where id = p_moto and client_id = c.id;
  if m.id is null then raise exception 'Moto introuvable'; end if;
  if coalesce(trim(p_titre), '') = '' then raise exception 'Indiquez ce qui a été fait'; end if;
  insert into public.interventions (garage_id, moto_id, date, km, titre, montant_ttc, preuve)
  values (c.garage_id, m.id, coalesce(p_date, current_date), p_km, left(p_titre, 200), p_montant, 'd');
  if p_km is not null and p_km > m.km and p_km < 1000000 then update public.motos set km = p_km where id = m.id; end if;
  return true;
end $$;

-- Droits : les fonctions motard sont appelables sans compte, les autres seulement connecté.
revoke all on function public.motard_client(uuid) from public, anon, authenticated;
revoke all on function public.creer_garage(text) from public, anon;
grant execute on function public.creer_garage(text) to authenticated;
grant execute on function public.motard_dossier(uuid) to anon, authenticated;
grant execute on function public.motard_repondre_devis(uuid, uuid, boolean) to anon, authenticated;
grant execute on function public.motard_demander_rdv(uuid, uuid, date, text) to anon, authenticated;
grant execute on function public.motard_maj_km(uuid, uuid, int) to anon, authenticated;
grant execute on function public.motard_ajouter_entretien(uuid, uuid, date, int, text, numeric) to anon, authenticated;

-- ============================================================
-- Droits d'accès à l'API (rôles Supabase)
-- Le connecté (garage) accède aux tables, protégées par RLS ci-dessus.
-- L'anonyme n'a aucun accès direct aux tables : seules les fonctions motard ci-dessus sont ouvertes.
-- ============================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;
revoke all on public.compteurs from authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public revoke all on tables from anon;

-- ============================================================
-- Espace administrateur (créateur du site)
-- Un administrateur voit et modifie les données de tous les garages.
-- Il est listé à la main dans la table administrateurs (requête SQL).
-- ============================================================
create table if not exists public.administrateurs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ajoute_le timestamptz not null default now()
);
alter table public.administrateurs enable row level security;
-- Aucune politique : la table n'est lue que par les fonctions ci-dessous.

create or replace function public.est_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.administrateurs where user_id = auth.uid());
$$;

-- Accès admin en plus des politiques garage (les politiques permissives s'additionnent).
do $$
declare t text;
begin
  foreach t in array array['garages','garage_membres','prestations','clients','motos','documents','interventions','rdv','travaux','rappels'] loop
    execute format('drop policy if exists %I on public.%I', t || '_admin', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.est_admin()) with check (public.est_admin())', t || '_admin', t);
  end loop;
end $$;

-- Tâches du chantier du site (admin uniquement).
create table if not exists public.taches (
  id uuid primary key default gen_random_uuid(),
  titre text not null check (length(trim(titre)) > 0),
  details text,
  statut text not null default 'a_faire' check (statut in ('a_faire','en_cours','fait')),
  priorite text not null default 'normale' check (priorite in ('haute','normale','basse')),
  categorie text not null default 'Produit',
  echeance date,
  cree_le timestamptz not null default now(),
  termine_le timestamptz
);
alter table public.taches enable row level security;
drop policy if exists taches_admin on public.taches;
create policy taches_admin on public.taches for all to authenticated
  using (public.est_admin()) with check (public.est_admin());

-- Tickets : demandes des garages (et signalements des motards) suivies par l'administrateur.
create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  sujet text not null check (length(trim(sujet)) > 0),
  message text,
  origine text not null default 'garage' check (origine in ('garage','motard')),
  statut text not null default 'ouvert' check (statut in ('ouvert','en_cours','resolu')),
  reponse text,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create index if not exists tickets_garage on public.tickets(garage_id);
alter table public.tickets enable row level security;
drop policy if exists tickets_garage on public.tickets;
create policy tickets_garage on public.tickets for select to authenticated
  using (public.est_membre(garage_id));
drop policy if exists tickets_garage_ajout on public.tickets;
create policy tickets_garage_ajout on public.tickets for insert to authenticated
  with check (public.est_membre(garage_id) and origine = 'garage' and statut = 'ouvert' and reponse is null);
drop policy if exists tickets_admin on public.tickets;
create policy tickets_admin on public.tickets for all to authenticated
  using (public.est_admin()) with check (public.est_admin());

-- Tableau de bord : chiffres agrégés, réservés aux administrateurs.
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.est_admin() then raise exception 'Réservé aux administrateurs'; end if;
  select jsonb_build_object(
    'comptes', (select count(*) from auth.users),
    'comptes_confirmes', (select count(*) from auth.users where email_confirmed_at is not null),
    'connexions_7j', (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
    'garages', (select count(*) from public.garages),
    'garages_actifs_30j', (select count(distinct garage_id) from public.documents where date >= current_date - 30),
    'clients', (select count(*) from public.clients),
    'motos', (select count(*) from public.motos),
    'devis_30j', (select count(*) from public.documents where type = 'devis' and date >= current_date - 30),
    'factures_30j', (select count(*) from public.documents where type = 'facture' and date >= current_date - 30),
    'rdv_a_venir', (select count(*) from public.rdv where debut >= now()),
    'tickets_ouverts', (select count(*) from public.tickets where statut <> 'resolu'),
    'taches_total', (select count(*) from public.taches),
    'taches_faites', (select count(*) from public.taches where statut = 'fait'),
    'activite_14j', (select coalesce(jsonb_agg(jsonb_build_object('jour', j::date, 'documents',
        (select count(*) from public.documents d where d.date = j::date)) order by j), '[]'::jsonb)
        from generate_series(current_date - 13, current_date, interval '1 day') j),
    'garages_liste', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'nom', g.nom, 'ville', g.ville,
        'clients', (select count(*) from public.clients c where c.garage_id = g.id),
        'documents', (select count(*) from public.documents d where d.garage_id = g.id),
        'cree_le', g.created_at) order by g.nom), '[]'::jsonb) from public.garages g)
  ) into r;
  return r;
end $$;

-- Création d'un garage par l'administrateur (démonstration ou client), sans compte rattaché.
create or replace function public.admin_creer_garage(p_nom text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if not public.est_admin() then raise exception 'Réservé aux administrateurs'; end if;
  insert into public.garages (nom) values (coalesce(nullif(trim(p_nom), ''), 'Nouveau garage')) returning id into g;
  insert into public.prestations (garage_id, libelle, prix_ht, ordre) values
    (g, 'Vidange et filtre à huile', 75, 1),
    (g, 'Plaquettes de frein avant (paire, pose comprise)', 62, 2),
    (g, 'Pneu avant, montage et équilibrage', 107, 3),
    (g, 'Pneu arrière, montage et équilibrage', 135, 4),
    (g, 'Kit chaîne complet', 138, 5),
    (g, 'Révision complète', 158, 6),
    (g, 'Main-d''œuvre (1 heure)', 60, 7);
  return g;
end $$;

revoke all on function public.admin_creer_garage(text) from public, anon;
grant execute on function public.admin_creer_garage(text) to authenticated;

revoke all on function public.est_admin() from public, anon;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.est_admin() to authenticated;
grant execute on function public.admin_stats() to authenticated;

grant select, insert, update, delete on public.administrateurs, public.taches, public.tickets to authenticated;
revoke all on public.administrateurs from authenticated;
