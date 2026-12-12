# Motavia · version pilote (essai d'un mois en garage)

Application réelle, séparée de la démo publique :

- **Espace garage** : `pilote/index.html` (connexion, agenda, clients et motos, devis, factures, atelier, rappels, réglages)
- **Espace motard** : `pilote/motard.html?t=…` (lien privé envoyé par le garage à chaque client, sans compte)

Adresse une fois publié : `https://noahrmn.github.io/motavia-demo/pilote/`

## Deux modes

| Mode | Quand | Données |
|---|---|---|
| **Démo local** (`config.js` vide) | Présentation au garage, tout de suite | Dans le navigateur de l'appareil uniquement |
| **En ligne** (`config.js` rempli) | Essai réel d'un mois | Base Supabase, accessible depuis tout appareil, espace motard relié |

En mode démo local, à la création du garage, cochez « Ajouter quelques clients d'exemple » pour avoir un agenda rempli pendant la présentation. Le mode démo n'envoie pas d'e-mails automatiques.

## Mise en ligne pour l'essai (environ 30 minutes, gratuit)

### 1. Base de données Supabase

1. Créez un compte sur supabase.com, puis **New project**. Région : **West EU (Paris)** ou **Frankfurt** (données en Europe, RGPD). Notez le mot de passe de la base.
2. **SQL Editor > New query** : collez tout le contenu de `supabase/schema.sql`, cliquez **Run**. Le script peut être relancé sans perte de données.
3. **Authentication > URL Configuration** :
   - Site URL : `https://noahrmn.github.io/motavia-demo/pilote/`
   - Redirect URLs : ajoutez la même adresse.
4. **Project Settings > API** : copiez **Project URL** et la clé **anon public**, collez-les dans `pilote/config.js`, puis publiez (commit et push sur `main`).

### 2. Créer le compte du garage

1. Ouvrez l'adresse du pilote, onglet « Créer le compte du garage », avec l'e-mail du garagiste (ou le vôtre, puis donnez-lui les identifiants).
2. Confirmez l'e-mail reçu, connectez-vous, donnez le nom du garage.
3. Dans Supabase, **Authentication > Sign In / Providers** : désactivez **Allow new users to sign up**. Plus personne ne peut créer de compte sur votre base.

Un compte = un garage. Pour plusieurs postes dans le garage, utilisez le même identifiant sur chaque appareil.

### 3. Rappels par e-mail (Brevo, gratuit jusqu'à 300 e-mails/jour)

1. Compte sur brevo.com. **Expéditeurs** : ajoutez et validez l'adresse d'envoi (la vôtre ou celle du garage).
2. **SMTP & API > Clés API** : créez une clé.
3. Dans Supabase, **Edge Functions > Deploy a new function > Via Editor** : nom `envoyer-rappels`, collez le contenu de `supabase/functions/envoyer-rappels/index.ts`, déployez.
4. **Edge Functions > Secrets** : ajoutez `BREVO_API_KEY` (la clé) et `EXPEDITEUR_EMAIL` (l'adresse validée).

Les e-mails partent au nom du garage ; les réponses des clients arrivent à l'e-mail du garage (Réglages > Garage). Sans cette étape, le bouton « Message… » de chaque ligne prépare quand même l'e-mail ou le SMS depuis le téléphone du garagiste.

## Espace administrateur (créateur du site)

Le compte administrateur voit et modifie les données de tous les garages, et dispose d'un tableau de bord : comptes, garages, activité, avancement du chantier, tâches et tickets.

1. Créez le compte (Supabase > Authentication > Users > « Invite user », ou via le formulaire d'inscription si les inscriptions sont ouvertes).
2. Dans Supabase > SQL Editor, déclarez-le administrateur (remplacez l'adresse) :
   `insert into public.administrateurs (user_id) select id from auth.users where email = 'votre@adresse.fr' on conflict do nothing;`
3. Connectez-vous : l'entrée « Administration » apparaît dans le menu. Le bouton « Ouvrir » d'un garage permet de le consulter et de le modifier ; « Revenir à l'administration » ferme ce garage.

Les données clients des garages sont visibles par l'administrateur. Cela vous place en sous-traitant au sens du RGPD : prévoyez-le dans les mentions légales et le contrat avec chaque garage.

## Ce que le garage personnalise (Réglages)

- **Garage** : nom, logo, couleur, adresse, téléphone, e-mail, site, horaires affichés aux clients, nombre de postes, amplitude de l'agenda.
- **Prestations et tarifs** : catalogue utilisé dans les devis (7 prestations par défaut, à ajuster).
- **Devis et factures** : raison sociale, SIRET, TVA intracom., RCS/RM, taux de TVA (0 si franchise), taux horaire, validité des devis, conditions de paiement, mentions légales.
- **Rappels** : fréquence d'entretien, délai d'avance, objet et texte du message (avec {prenom}, {moto}, {echeance}, {lien}…).
- **Compte et données** : mot de passe, export complet (JSON) et export clients (CSV pour Excel).

## Ce qui fonctionne

- Agenda par jour et par poste, demandes de rendez-vous des motards à planifier, message de confirmation prêt à envoyer.
- Fiches clients, plusieurs motos par client, historique d'entretien avec niveau de preuve, prochain entretien calculé automatiquement.
- Devis (brouillon, envoi, acceptation par le client en ligne ou manuelle), passage à l'atelier, facture.
- Factures numérotées sans trou par année (F-2026-0001…), impossibles à modifier ou supprimer une fois émises (protégé dans la base), impression ou PDF.
- Atelier en 4 étapes visibles par le client, message « moto prête » en un clic.
- Rappels d'entretien : liste des échéances, envoi groupé par e-mail aux clients qui ont donné leur accord, journal des envois.
- Espace motard : historique, devis à accepter, factures, suivi atelier, demande de rendez-vous, mise à jour du kilométrage, entretiens faits ailleurs.
- Sécurité : chaque garage ne voit que ses données (règles RLS testées), le motard n'accède qu'à son dossier par un lien impossible à deviner.

## Limites connues de la version pilote

- Pas d'envoi de SMS automatique (les SMS partent du téléphone du garagiste).
- Pas de paiement en ligne ni d'avoir automatique (une facture se corrige par un avoir fait à la main).
- Pas de mode hors connexion.
- Les fiches techniques constructeur ne sont pas encore intégrées.

## RGPD, à faire avant l'essai

- Pendant l'essai, le garage est responsable des données de ses clients, Motavia (vous) est sous-traitant. Faites signer au garage un court accord d'essai qui le précise (durée, données traitées, hébergement Supabase en Europe, suppression ou restitution à la fin).
- Le garage coche « accepte les rappels » seulement si le client l'a accepté.
- À la fin de l'essai : export (Réglages > Compte et données) remis au garage, puis suppression du projet Supabase si l'essai ne continue pas.

## Vérification rapide avant le rendez-vous

1. Connexion, création du garage, logo et SIRET renseignés.
2. Un client test avec votre propre e-mail, une moto, un devis envoyé.
3. Ouvrir le lien reçu sur votre téléphone, accepter le devis : il passe en « Accepté » côté garage.
4. Passer à l'atelier, facturer : la facture s'imprime et l'historique de la moto est à jour.
5. Rappels : mettre une date de prochain entretien proche sur la moto test, envoyer, vérifier la réception.
