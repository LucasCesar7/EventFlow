---
name: eventflow-ux
description: Ergonomie, états d'interface et règles de sobriété technique pour le frontend EventFlow. À charger lors de l'implémentation de pages, formulaires, filtres et parcours de réservation.
---

# UX & Sobriété Frontend — EventFlow

## Les 5 états obligatoires par écran

Ne jamais livrer uniquement l'état « idéal ». Chaque vue consommant des données doit gérer :

1. **Chargement :** squelette simple ou état discret sans décalage de mise en page (CLS).
2. **Vide :** message clair et utile (ex. « Aucun événement prévu pour ce filtre » + bouton « Réinitialiser les filtres »).
3. **Erreur :** message compréhensible à côté du problème avec action de reprise (jamais d'erreur silencieuse ni d'`alert()` navigateur).
4. **Cas métier limite :** événement complet (bouton désactivé + mention explicite), événement passé, inscription déjà effectuée (proposer l'annulation clairement).
5. **Succès :** confirmation visuelle immédiate et non intrusive (bannière ou toast discret + mise à jour du compteur de places).

## Ergonomie des formulaires & réservation

- Labels toujours visibles au-dessus des champs (jamais uniquement en `placeholder`).
- Validation claire champ par champ en français naturel.
- Protection contre le double-clic : désactiver le bouton de soumission et afficher un libellé d'attente (« Réservation... ») pendant la requête.
- Confirmation explicite avant toute action destructive (annulation d'une réservation, suppression d'un événement côté admin).

## Responsive & Accessibilité de base

- HTML sémantique strict (`header`, `main`, `nav`, `article`, `button` pour les actions, `a` pour la navigation).
- États `:focus-visible` visibles au clavier sur tous les éléments interactifs.
- Contraste suffisant (WCAG AA minimum) entre texte et fond.
- Zéro débordement horizontal à `375px` de large (mobile).

## Règle anti-sur-ingénierie

- Réutiliser la stack, les composants et le système CSS déjà en place dans le dépôt.
- Ne pas installer de nouvelle librairie UI lourde sans validation préalable.
- Découper uniquement quand un bloc se répète ou devient difficile à lire ; garder des fichiers courts, directs et sans abstractions inutiles.
