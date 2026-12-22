# ADR 0004 - stockage et transport du refresh token (TP-04)

- Statut : accepté
- Date : 2026-12-22

## Contexte

`auth-service` délivre à la connexion un jeton d'accès JWT RS256 de 15 minutes et un refresh token.
`retrait-service` vérifie le jeton d'accès sans base, avec la clé publique du JWKS : on ne peut donc
pas le retirer avant son `exp`, c'est pourquoi il est court. Le refresh token sert à obtenir de
nouveaux jetons sans redemander le mot de passe : s'il fuit, un attaquant peut prolonger la session.

Il faut décider où le client le garde, comment il est transporté, comment le serveur le stocke,
sa durée de vie, et ce qui se passe s'il est volé.

Contraintes : nos clients sont Bruno et les tests (pas de navigateur) ; aucun refresh token en clair
en base ; la déconnexion doit couper la session.

## Options envisagées

1. **JWT signé, non stocké côté serveur.**
   - Avantages : aucune table, vérification sans base.
   - Inconvénients : impossible à révoquer avant 7 jours, pas de détection de réutilisation,
     déconnexion sans effet côté serveur.
2. **Jeton opaque (32 octets aléatoires), empreinte SHA-256 en base, rotation à chaque usage,
   renvoyé dans le corps JSON.**
   - Avantages : révocable, une fuite de la base ne donne aucun jeton utilisable, réutilisation
     détectable, simple à utiliser depuis Bruno ou un mobile.
   - Inconvénients : une requête en base à chaque rafraîchissement ; dans un navigateur, il serait
     lisible par un script injecté (XSS).
3. **Même jeton opaque, dans un cookie `HttpOnly; Secure; SameSite=Strict; Path=/auth`.**
   - Avantages : illisible par le JavaScript de la page, envoyé seulement vers `/auth`.
   - Inconvénients : ne concerne que les navigateurs, demande de gérer CORS et CSRF, moins pratique
     dans Bruno et les tests.

## Décision

Nous retenons l'**option 2** : jeton opaque de 32 octets, valable **7 jours**, à usage unique,
transporté dans le **corps** des requêtes et des réponses. La table `refresh_tokens` ne garde que
l'empreinte SHA-256, la famille, l'expiration, la date d'utilisation et la date de révocation.

Bruno le garde dans une variable. Un client mobile utiliserait le stockage sécurisé du système.
Si un client navigateur arrive, nous ajouterons l'option 3 pour lui, sans changer le stockage serveur.

## Conséquences

- Rotation : chaque rafraîchissement marque le jeton utilisé de façon atomique (de deux requêtes
  simultanées, une seule réussit) et en délivre un nouveau dans la même famille.
- Réutilisation : un jeton déjà utilisé qui revient révoque toute sa famille. Le voleur et la
  victime sont déconnectés, la victime se reconnecte avec son mot de passe.
- Déconnexion : révoque la famille. Le jeton d'accès déjà émis reste valable 15 minutes au plus.
- À surveiller : purger les lignes expirées ; HTTPS obligatoire hors développement.