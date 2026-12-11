import { HttpErrorResponse } from '@angular/common/http';

/** Seuil en dessous duquel un événement affiche l'alerte « Dernières places ». */
export const SEUIL_DERNIERES_PLACES = 5;

/** Extrait un message d'erreur lisible depuis une réponse d'erreur API Platform. */
export function extraireErreurApi(erreur: unknown, messageParDefaut: string): string {
  if (erreur instanceof HttpErrorResponse && erreur.error && typeof erreur.error === 'object') {
    const corps = erreur.error as Record<string, unknown>;
    if (typeof corps['detail'] === 'string' && corps['detail'].trim() !== '') {
      return corps['detail'];
    }
    if (
      typeof corps['hydra:description'] === 'string' &&
      corps['hydra:description'].trim() !== ''
    ) {
      return corps['hydra:description'];
    }
    if (typeof corps['message'] === 'string' && corps['message'].trim() !== '') {
      return corps['message'];
    }
  }
  return messageParDefaut;
}

/** Formate un prix en centimes vers une chaîne lisible en euros (ex : 1500 -> "15,00 €"). */
export function formaterPrix(prixCentimes: number): string {
  if (prixCentimes <= 0) {
    return 'Gratuit';
  }
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
  }).format(prixCentimes / 100);
}

/** Indique si la date de début d'un événement est déjà dépassée. */
export function estEvenementPasse(startsAt: string): boolean {
  return new Date(startsAt).getTime() <= Date.now();
}

/** Formate le libellé des places restantes. */
export function formaterPlacesRestantes(placesRestantes: number, capacite: number): string {
  if (placesRestantes <= 0) {
    return `0 / ${capacite} place`;
  }
  const suffixe = placesRestantes > 1 ? 'places restantes' : 'place restante';
  return `${placesRestantes} ${suffixe} / ${capacite}`;
}

/** Déclenche le téléchargement navigateur d'un Blob PDF. */
export function telechargerBlobPdf(fichierPdf: Blob, nomFichier: string): void {
  const urlTemporaire = URL.createObjectURL(fichierPdf);
  const lien = document.createElement('a');
  lien.href = urlTemporaire;
  lien.download = nomFichier;
  lien.click();
  URL.revokeObjectURL(urlTemporaire);
}
