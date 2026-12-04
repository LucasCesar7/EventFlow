import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

export interface InscriptionItem {
  id: number;
  evenement: string;
  dateInscription: string;
  statut: 'confirmee' | 'en_attente_paiement' | 'annulee';
}

interface HydraCollection<T> {
  member: T[];
  totalItems: number;
}

/** Extrait l'identifiant numérique d'un événement depuis son IRI (ex: "/api/events/3" -> 3). */
export function extractEventIdFromIri(iri: string): number | null {
  const match = /\/(\d+)$/.exec(iri);
  return match ? Number(match[1]) : null;
}

@Injectable({ providedIn: 'root' })
export class InscriptionService {
  private readonly http = inject(HttpClient);

  listMine(): Observable<InscriptionItem[]> {
    return this.http
      .get<HydraCollection<InscriptionItem>>('/api/inscriptions')
      .pipe(map((collection) => collection.member));
  }

  register(eventId: number): Observable<InscriptionItem> {
    return this.http.post<InscriptionItem>(
      `/api/events/${eventId}/inscriptions`,
      {},
      { headers: new HttpHeaders({ 'Content-Type': 'application/ld+json' }) },
    );
  }

  cancel(inscriptionId: number): Observable<void> {
    return this.http.delete<void>(`/api/inscriptions/${inscriptionId}`);
  }
}
