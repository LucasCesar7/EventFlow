import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

/** Représentation d'une inscription renvoyée par l'API. */
export interface ElementInscription {
  id: number;
  evenement: string;
  dateInscription: string;
  statut: 'confirmee' | 'en_attente_paiement' | 'annulee' | 'payee';
  urlPaiement?: string | null;
}

/** Collection au format JSON-LD / Hydra renvoyée par API Platform. */
interface CollectionHydra<T> {
  member: T[];
  totalItems: number;
}

/** Extrait l'identifiant numérique d'un événement depuis son IRI (ex : "/api/events/3" -> 3). */
export function extraireIdEvenementDepuisIri(iri: string): number | null {
  const correspondance = /\/(\d+)$/.exec(iri);
  return correspondance ? Number(correspondance[1]) : null;
}

@Injectable({ providedIn: 'root' })
export class InscriptionService {
  private readonly http = inject(HttpClient);

  /** Récupère les inscriptions de l'utilisateur connecté. */
  listerMesInscriptions(): Observable<ElementInscription[]> {
    return this.http
      .get<CollectionHydra<ElementInscription>>('/api/inscriptions')
      .pipe(map((collection) => collection.member));
  }

  /** Inscrit l'utilisateur connecté à l'événement indiqué. */
  inscrire(evenementId: number): Observable<ElementInscription> {
    return this.http.post<ElementInscription>(
      `/api/events/${evenementId}/inscriptions`,
      {},
      { headers: new HttpHeaders({ 'Content-Type': 'application/ld+json' }) },
    );
  }

  /** Annule une inscription existante de l'utilisateur connecté. */
  annuler(inscriptionId: number): Observable<void> {
    return this.http.delete<void>(`/api/inscriptions/${inscriptionId}`);
  }

  /** Télécharge le billet PDF d'une inscription confirmée ou payée (JWT ajouté par l'intercepteur). */
  telechargerBillet(inscriptionId: number): Observable<Blob> {
    return this.http.get(`/api/inscriptions/${inscriptionId}/billet`, {
      responseType: 'blob',
    });
  }
}
