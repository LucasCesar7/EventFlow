---
name: eventflow-design
description: Direction visuelle sobre et moderne pour l'interface d'EventFlow. À charger pour toute création ou refonte d'écran, composant, layout ou feuille de style.
---

# Direction Visuelle — EventFlow

## Intention

Interface claire, fonctionnelle et chaleureuse, inspirée d'un agenda culturel moderne (style éditorial propre). Le contenu prime sur la décoration : un utilisateur doit identifier un événement, sa date, le lieu et le nombre de places restantes en moins de 2 secondes.

## Palette & Surfaces (Mode clair par défaut)

Utiliser des variables CSS centralisées (adapter les noms au projet existant) :

- **Fond de page :** blanc cassé chaud (`#F8F7F4`) — jamais de blanc pur agressif partout.
- **Surfaces / Cartes :** blanc (`#FFFFFF`) délimitées par une bordure fine (`1px solid #E6E4DD`) plutôt que par des ombres portées lourdes.
- **Texte principal :** charbon (`#18181B`).
- **Texte secondaire / métadonnées :** gris neutre (`#64646A`).
- **Couleur d'accent UNIQUE :** bleu cobalt (`#1D4ED8`, hover `#1E40AF`) ou terracotta (`#C2410C`, hover `#9A3412`) — choisir UNE seule couleur pour tout le projet et la réserver strictement aux CTA principaux et états actifs.
- **Statuts sémantiques discrets (fond pastel + texte foncé) :**
  - Disponible : vert doux (`#ECFDF5` / `#065F46`)
  - Dernières places : ambre (`#FFFBEB` / `#92400E`)
  - Complet / Annulé : neutre ou rouge discret (`#FEF2F2` / `#991B1B`)

## Typographie & Espacements

- 1 police sans-serif propre (ex. `Plus Jakarta Sans`, `Inter` ou police système propre) avec hiérarchie franche par taille et graisse.
- Appliquer `font-variant-numeric: tabular-nums` sur toutes les dates, heures, prix et compteurs de places.
- Espacements généreux et réguliers (échelle de 4px/8px), largeur de lecture plafonnée (`max-width: 1120px` centré).
- Rayons de bordure cohérents et modérés (`8px` boutons/inputs, `12px` cartes).

## Liste noire stricte (Anti-effet « généré par IA »)

- **Interdit :** dégradés violet/indigo/cyan, fonds sombres néon, effets glow ou glassmorphism (`backdrop-filter` abusif).
- **Interdit :** emojis utilisés comme icônes d'interface (utiliser des icônes SVG sobres à trait fin uniforme, ex. Lucide, 16px–20px).
- **Interdit :** fausses sections marketing inutiles (« Pourquoi nous choisir ? », grille de 3 cartes avec icônes dans des cercles colorés, témoignages inventés).
- **Interdit :** animations rebondissantes, effets `scale()` exagérés au survol ou transitions lentes (rester entre `150ms` et `200ms` max, sobres).
- **Interdit :** plus de 2 badges par carte d'événement.

## Règles spécifiques EventFlow

- **Header :** simple, hauteur compacte (64px), logo texte propre à gauche, navigation courte (3–4 liens max), action utilisateur à droite.
- **Carte d'événement :** bloc date bien lisible (ex. `14 MAI`), titre (max 2 lignes), heure + lieu, indicateur de places restantes, un seul bouton d'action clair. Image optionnelle au ratio fixe `16/9` avec fallback sobre si absente.
- **Page détail d'événement :** layout 2 colonnes sur desktop (description + infos pratiques à gauche, bloc de réservation sticky à droite), empilé proprement sur mobile.
